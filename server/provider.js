import express from 'express'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fail } from './store.js'

const modelPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/
const taskPattern = /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,179}$/
const emptyModels = () => ({ image: [], chat: [], video: [] })
export function listProviders(db, activeOnly = false) {
  const rows = db.prepare('SELECT id,name,enabled,base,models FROM provider' + (activeOnly ? ' WHERE enabled=1' : '') + ' ORDER BY id').all()
  return rows.map(row => ({ id: row.id, name: row.name, enabled: Boolean(row.enabled), base: row.base, models: JSON.parse(row.models), configured: true }))
}
export function providerInfo(db, id = 1) {
  const row = db.prepare('SELECT base,models,enabled FROM provider WHERE id=?').get(id)
  return row ? { base: row.base, models: JSON.parse(row.models), configured: Boolean(row.enabled) }
    : { base: '', models: emptyModels(), configured: false }
}
function providerConnection(store, input, id) {
  let url
  try { url = new URL(input.base) } catch { fail(400, '请填写有效的供应商地址') }
  const local = ['localhost','127.0.0.1','[::1]'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
      url.search || url.hash || url.username || url.password) fail(400, '供应商地址需要 HTTPS，本机可用 HTTP')
  const base = url.href.replace(/\/+$/, '').replace(/\/v1$/, '')
  const old = id == null ? null : store.db.prepare('SELECT base,cipher,name,enabled FROM provider WHERE id=?').get(id)
  const key = String(input.key || '').trim()
  if ((base !== old?.base && !key) || /[\r\n]/.test(key) || key.length > 4096) fail(400, '请为此供应商填写有效的新密钥')
  return { base, key, old }
}

export async function fetchProviderModels(store, input, id = 1) {
  const { base, key, old } = providerConnection(store, input, id)
  let response
  try {
    response = await fetch(base + '/v1/models', {
      headers: { Accept: 'application/json', Authorization: 'Bearer ' + (key || store.decrypt(old.cipher)) },
      redirect: 'error', signal: AbortSignal.timeout(20_000)
    })
  } catch {
    fail(502, '无法连接模型列表，请检查供应商地址后重试')
  }
  if (!response.ok) {
    await response.body?.cancel()
    const hint = [401, 403].includes(response.status) ? '请检查供应商 Key 和模型读取权限' : '请检查供应商地址和模型列表接口'
    fail(502, '拉取失败（HTTP ' + response.status + '），' + hint)
  }
  const data = await response.json().catch(() => fail(502, '供应商未返回有效的模型列表 JSON'))
  const items = Array.isArray(data) ? data : data?.data ?? data?.models
  if (!Array.isArray(items)) fail(502, '供应商响应中没有模型列表')
  const models = new Map()
  let skipped = 0
  for (const item of items) {
    const id = typeof item === 'string' ? item.trim() : typeof item?.id === 'string' ? item.id.trim() : ''
    if (!modelPattern.test(id)) { skipped++; continue }
    if (models.has(id)) continue
    const modalities = item?.architecture?.output_modalities ?? item?.output_modalities
    const endpoints = Array.isArray(item?.supported_endpoint_types) ? item.supported_endpoint_types : []
    const outputs = Array.isArray(modalities) ? modalities : []
    let kind = null
    if (outputs.includes('embedding') || item?.type === 'embedding') kind = 'embedding'
    else if (outputs.includes('video') || endpoints.includes('video-generation')) kind = 'video'
    else if (outputs.includes('image') || endpoints.includes('image-generation')) kind = 'image'
    else if (['image','video','chat'].includes(item?.type)) kind = item.type
    models.set(id, { id, kind })
  }
  if (!models.size) fail(422, items.length ? '供应商返回的模型 ID 均不受当前工作台支持' : '供应商没有返回可用模型，请检查密钥的模型权限')
  return { models: [...models.values()], skipped }
}

export function saveProvider(store, input, id = 1) {
  const { base, key, old } = providerConnection(store, input, id)
  const name = String(input.name ?? old?.name ?? '平台提供').trim()
  if (!name || name.length > 60) fail(400, '供应商名称需要 1 至 60 个字符')
  if (input.enabled !== undefined && typeof input.enabled !== 'boolean') fail(400, '供应商状态无效')
  const enabled = Number(input.enabled ?? old?.enabled ?? true)
  const models = emptyModels()
  for (const kind of Object.keys(models)) {
    const entries = input.models?.[kind]
    if (!Array.isArray(entries) || entries.length > 100 || entries.some(m => typeof m !== 'string' || !modelPattern.test(m))) fail(400, '模型 ID 格式有误')
    models[kind] = [...new Set(entries)]
  }
  if (!Object.values(models).flat().length) fail(400, '请至少开放一个模型')
  const cipher = key ? store.encrypt(key) : old.cipher
  if (old) {
    store.db.prepare('UPDATE provider SET name=?,enabled=?,base=?,cipher=?,models=? WHERE id=?')
      .run(name,enabled,base,cipher,JSON.stringify(models),id)
    return Number(id)
  }
  const result = store.db.prepare('INSERT INTO provider(id,name,enabled,base,cipher,models) VALUES(?,?,?,?,?,?)')
    .run(id, name, enabled, base, cipher, JSON.stringify(models))
  return Number(result.lastInsertRowid)
}
export const quotaDay = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
export function usedToday(db, user) {
  return db.prepare('SELECT count FROM usage WHERE platform_hash=? AND day=?').get(user.platform_hash, quotaDay())?.count || 0
}
function reserve(db, user, day) {
  if (!user.daily_limit) fail(429, '今日平台额度已用完')
  const result = db.prepare('INSERT INTO usage(platform_hash,day,count) VALUES(?,?,1) ON CONFLICT(platform_hash,day) DO UPDATE SET count=count+1 WHERE count < ?')
    .run(user.platform_hash, day, user.daily_limit)
  if (!result.changes) fail(429, '今日平台额度已用完')
}

async function providerErrorMessage(response, key) {
  const prefix = '供应商返回 HTTP ' + response.status
  if (!response.body || !/json/i.test(response.headers.get('content-type') || '')) {
    await response.body?.cancel()
    return prefix
  }
  const reader = response.body.getReader()
  const chunks = []
  let bytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.length
      if (bytes > 16_384) { await reader.cancel(); return prefix }
      chunks.push(value)
    }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    const message = body?.error?.message ?? body?.message ?? body?.error
    if (typeof message !== 'string') return prefix
    const detail = message.replaceAll(key, '[已隐藏]')
      .replace(/(?:Bearer\s+|sk-)[a-z0-9._~+/=-]+/gi, '[已隐藏]')
      .replace(/https?:\/\/\S+|[a-z0-9+/=_-]{96,}/gi, '[已隐藏]')
      .replace(/\s+/g, ' ').trim().slice(0, 320)
    return detail ? prefix + ' · ' + detail : prefix
  } catch {
    return prefix
  } finally {
    reader.releaseLock()
  }
}

export function providerRouter(store) {
  const { db } = store
  const router = express.Router({ mergeParams: true })
  router.use(express.raw({ type: () => true, limit: '32mb', inflate: false }))
  router.use(async (req, res) => {
    const path = req.path
    const video = /^\/v1\/videos\/([A-Za-z0-9_.-]+)(\/content)?$/.exec(path)
    const gemini = /^\/v1beta\/models\/([\w.-]+):generateContent$/.exec(path)
    const kind = path === '/v1/chat/completions' ? 'chat' : path === '/v1/videos' ? 'video'
      : ['/v1/images/generations','/v1/images/edits'].includes(path) || gemini ? 'image' : null
    if (req.url.includes('?') || !(req.method === 'POST' && kind || req.method === 'GET' && video)) fail(404, '接口不存在')
    const row = db.prepare('SELECT * FROM provider WHERE id=? AND enabled=1').get(req.params.providerId ?? 1)
    if (!row) fail(503, '此供应商已停用或移除，请刷新并重新选择模型')
    const videoProvider = row.id + '|' + row.base
    if (video && (!taskPattern.test(video[1]) || !db.prepare('SELECT 1 FROM videos WHERE provider=? AND task=? AND user_id=?')
      .get(videoProvider, video[1], req.user.id))) fail(404, '视频任务不存在')
    const contentType = req.get('content-type') || ''
    const day = quotaDay()
    if (kind) {
      let model, count
      try {
        if (path === '/v1/images/edits' && /^multipart\/form-data;/i.test(contentType)) {
          const form = await new Response(req.body, { headers: { 'Content-Type': contentType } }).formData()
          if (form.getAll('model').length !== 1 || form.getAll('n').length > 1) fail(400, '模型或数量无效')
          model = form.get('model')
          count = form.get('n') ?? 1
        } else {
          if (!req.is('application/json')) fail(415, '需要 JSON 请求')
          const data = JSON.parse(req.body)
          model = gemini ? gemini[1] : data.model
          count = gemini ? data.generationConfig?.candidateCount ?? 1 : data.n ?? 1
        }
      } catch (err) {
        if (err.status) throw err
        fail(400, '请求数据无效')
      }
      if (!JSON.parse(row.models)[kind].includes(model)) fail(403, '平台尚未开放此模型')
      if (Number(count) !== 1) fail(400, '每次请求仅支持一份结果')
      reserve(db, req.assertSession(), day)
    }
    const key = store.decrypt(row.cipher)
    const headers = { Accept: req.get('accept') || '*/*' }
    if (!gemini || !new URL(row.base).hostname.endsWith('.googleapis.com')) headers.Authorization = 'Bearer ' + key
    if (gemini) headers['x-goog-api-key'] = key
    if (kind) headers['Content-Type'] = contentType
    if (req.get('X-Media2API-Protocol') === 'MEDIA2API') headers['X-Media2API-Protocol'] = 'MEDIA2API'
    let upstream
    try {
      upstream = await fetch(row.base + path, { method: req.method, headers, redirect: 'manual',
        body: kind ? req.body : undefined, signal: AbortSignal.timeout(10 * 60_000) })
    } catch {
      fail(502, '未收到供应商响应，请确认任务状态后再试')
    }
    if (!upstream.ok) {
      if (kind && upstream.status >= 400 && upstream.status < 500) {
        db.prepare('UPDATE usage SET count=count-1 WHERE platform_hash=? AND day=?').run(req.user.platform_hash, day)
      }
      const status = upstream.status === 400 || upstream.status === 429 ? upstream.status : 502
      fail(status, await providerErrorMessage(upstream, key))
    }
    if (kind === 'video') {
      const data = await upstream.json()
      const id = data?.id || data?.task_id || data?.data?.id
      if (typeof id !== 'string' || !taskPattern.test(id)) fail(502, '供应商未返回有效的视频任务 ID')
      const owner = db.prepare('INSERT INTO videos(provider,task,user_id) VALUES(?,?,?) ON CONFLICT DO NOTHING')
        .run(videoProvider, id, req.user.id)
      if (!owner.changes && !db.prepare('SELECT 1 FROM videos WHERE provider=? AND task=? AND user_id=?').get(videoProvider,id,req.user.id)) fail(502,'视频任务 ID 冲突')
      return res.status(upstream.status).json(data)
    }
    const mime = (upstream.headers.get('content-type') || '').split(';')[0].toLowerCase()
    const permitted = video?.[2] ? ['video/mp4','video/webm','application/octet-stream','video/quicktime'] : ['application/json','text/event-stream']
    if (!permitted.includes(mime)) {
      await upstream.body?.cancel()
      fail(502, '供应商返回了不支持的响应格式')
    }
    res.status(upstream.status).set('Content-Type', mime)
    if (upstream.body) await pipeline(Readable.fromWeb(upstream.body), res)
    else res.end()
  })
  return router
}
