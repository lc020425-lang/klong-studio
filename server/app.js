import express from 'express'
import { randomBytes, randomUUID } from 'node:crypto'
import { rateLimit } from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import { digest, fail, normalizeName, transaction, validQuota } from './store.js'
import { fetchProviderModels, listProviders, providerInfo, providerRouter, quotaDay, saveProvider, usedToday } from './provider.js'

const ttl = 7 * 24 * 3600_000
const dummyHash = bcrypt.hashSync(randomBytes(24).toString('hex'), 12)
const cookieName = 'studio_session'
const validPassword = password => typeof password === 'string' && password.length >= 8 && Buffer.byteLength(password) <= 72

export function createApp(store, { publicOrigin, assets }) {
  const { db } = store
  const app = express()
  app.disable('x-powered-by')
  const origin = publicOrigin && new URL(publicOrigin).origin
  const cookie = { httpOnly: true, secure: !origin || origin.startsWith('https:'), sameSite: 'strict', path: '/' }
  const publicUser = user => {
    const { configured, models } = providerInfo(db)
    const sources = listProviders(db, true).map(({ id,name,models }) => ({ id,name,models }))
    return { id: user.id, username: user.username, admin: Boolean(user.admin), dailyLimit: user.daily_limit,
      used: usedToday(db, user), provider: { configured, models, sources } }
  }
  app.use('/api/platform', (req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
    if (req.method !== 'GET' && (req.get('origin') !== origin || !origin)) fail(403, '请求来源不匹配，请检查 STUDIO_PUBLIC_ORIGIN')
    const token = /(?:^|;\s*)studio_session=([0-9a-f]{64})(?:;|$)/.exec(req.get('cookie') || '')?.[1]
    if (token) {
      req.sessionHash = digest(token)
      req.user = db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expires>? AND u.enabled=1').get(req.sessionHash, Date.now())
    }
    next()
  })
  const json = express.json({ limit: '64kb' })
  const loginLimit = rateLimit({ windowMs: 15 * 60_000, limit: 40, skipSuccessfulRequests: true,
    message: { error: '登录尝试过于频繁，请稍后再试' } })
  app.post('/api/platform/login', loginLimit, json, async (req, res) => {
    const password = req.body?.password
    if (typeof password !== 'string' || Buffer.byteLength(password) > 72) fail(401, '账号或密码有误')
    const user = db.prepare('SELECT * FROM users WHERE username=?').get(normalizeName(req.body.username))
    const valid = await bcrypt.compare(password, user?.password || dummyHash)
    const active = user && db.prepare('SELECT 1 FROM users WHERE id=? AND enabled=1 AND password=?').get(user.id, user.password)
    if (!valid || !active) fail(401, '账号或密码有误，或账号尚未启用')
    const token = randomBytes(32).toString('hex')
    db.exec('BEGIN IMMEDIATE')
    try {
      // Only the fingerprint is needed for attribution. The internal key has no public authentication endpoint.
      db.prepare('UPDATE users SET platform_hash=? WHERE id=? AND platform_hash IS NULL').run(digest(randomBytes(32)), user.id)
      db.prepare('UPDATE users SET last_login=? WHERE id=?').run(Date.now(), user.id)
      db.prepare('DELETE FROM sessions WHERE expires<=? OR hash=?').run(Date.now(), req.sessionHash || '')
      db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(digest(token),user.id,Date.now()+ttl)
      db.exec('COMMIT')
    } catch (error) { db.exec('ROLLBACK'); throw error }
    res.cookie(cookieName, token, { ...cookie, maxAge: ttl }).json(publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(user.id)))
  })
  app.use('/api/platform', (req, res, next) => {
    if (!req.user) fail(401, '请重新登录')
    req.assertSession = () => {
      const current = db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expires>? AND u.enabled=1')
        .get(req.sessionHash, Date.now())
      if (!current) fail(401, '请重新登录')
      return current
    }
    // A tab left open under another account must never charge this session.
    if ((req.path !== '/session' || req.get('X-Studio-Account')) && req.get('X-Studio-Account') !== req.user.id) fail(409, '当前登录账号已切换，请刷新页面')
    next()
  })
  app.get('/api/platform/session', (req,res) => res.json(publicUser(req.user)))
  app.post('/api/platform/logout', (req,res) => {
    db.prepare('DELETE FROM sessions WHERE hash=?').run(req.sessionHash)
    res.clearCookie(cookieName,cookie).sendStatus(204)
  })
  app.use('/api/platform/provider', providerRouter(store))
  app.use('/api/platform/providers/:providerId', providerRouter(store))
  app.use('/api/platform/admin', (req,res,next) => {
    if (!req.user.admin) fail(403, '需要管理员权限')
    next()
  }, json)
  app.get('/api/platform/admin/providers', (_req,res) => res.json(listProviders(db)))
  app.post('/api/platform/admin/providers', (req,res) => {
    res.status(201).json({ id: saveProvider(store, req.body, null) })
  })
  app.post('/api/platform/admin/providers/discover', async (req,res) => {
    res.json(await fetchProviderModels(store, req.body || {}, null))
  })
  app.param('providerAdminId', (_req,_res,next,id) => {
    if (!db.prepare('SELECT 1 FROM provider WHERE id=?').get(id)) fail(404, '供应商不存在')
    next()
  })
  app.post('/api/platform/admin/providers/:providerAdminId/discover', async (req,res) => {
    res.json(await fetchProviderModels(store, req.body || {}, req.params.providerAdminId))
  })
  app.put('/api/platform/admin/providers/:providerAdminId', (req,res) => {
    res.json({ id: saveProvider(store, req.body, req.params.providerAdminId) })
  })
  app.patch('/api/platform/admin/providers/:providerAdminId', (req,res) => {
    if (typeof req.body.enabled !== 'boolean') fail(400, '供应商状态无效')
    db.prepare('UPDATE provider SET enabled=? WHERE id=?').run(Number(req.body.enabled),req.params.providerAdminId)
    res.sendStatus(204)
  })
  app.delete('/api/platform/admin/providers/:providerAdminId', (req,res) => {
    transaction(db, () => {
      db.prepare("DELETE FROM videos WHERE provider LIKE ?").run(Number(req.params.providerAdminId) + '|%')
      db.prepare('DELETE FROM provider WHERE id=?').run(req.params.providerAdminId)
    })
    res.sendStatus(204)
  })
  app.get('/api/platform/admin/provider', (req,res) => res.json(providerInfo(db)))
  app.post('/api/platform/admin/provider/models', async (req,res) => {
    res.json(await fetchProviderModels(store, req.body || {}))
  })
  app.put('/api/platform/admin/provider', (req,res) => {
    saveProvider(store, req.body)
    res.json(providerInfo(db))
  })
  app.get('/api/platform/admin/users', (req,res) => {
    res.json(db.prepare(`SELECT u.id,u.username,u.admin,u.enabled,u.daily_limit,u.last_login,
      COALESCE(t.count,0) AS used, u.legacy_id IS NOT NULL AS imported
      FROM users u LEFT JOIN usage t ON t.platform_hash=u.platform_hash AND t.day=?
      ORDER BY u.admin DESC,u.username`).all(quotaDay()))
  })
  app.post('/api/platform/admin/users', async (req,res) => {
    const { password, dailyLimit } = req.body
    const username = normalizeName(req.body.username)
    if (!username || username.length > 64 || /[\s\x00-\x1f]/.test(username) || typeof password !== 'string' ||
        !validPassword(password) || !validQuota(dailyLimit)) fail(400, '请检查账号、密码（至少 8 位、最多 72 字节）和每日额度')
    const hash = await bcrypt.hash(password, 12)
    const inserted = db.prepare('INSERT INTO users(id,username,password,daily_limit) VALUES(?,?,?,?) ON CONFLICT(username) DO NOTHING')
      .run(randomUUID(), username, hash, dailyLimit)
    if (!inserted.changes) fail(409, '账号已存在')
    res.sendStatus(201)
  })
  app.patch('/api/platform/admin/users/:id', (req,res) => {
    const { enabled, dailyLimit } = req.body
    if (typeof enabled !== 'boolean' || !validQuota(dailyLimit)) fail(400, '额度或状态无效')
    const target = db.prepare('SELECT admin FROM users WHERE id=?').get(req.params.id)
    if (!target) fail(404, '账号不存在')
    if (target.admin && !enabled) fail(400, '管理员账号需要保持启用')
    transaction(db, () => {
      db.prepare('UPDATE users SET enabled=?,daily_limit=? WHERE id=?').run(Number(enabled),dailyLimit,req.params.id)
      if (!enabled) db.prepare('DELETE FROM sessions WHERE user_id=?').run(req.params.id)
    })
    res.sendStatus(204)
  })
  app.post('/api/platform/admin/users/:id/password', async (req,res) => {
    if (!validPassword(req.body.password)) fail(400, '新密码至少 8 位、最多 72 字节')
    const password = await bcrypt.hash(req.body.password,12)
    transaction(db, () => {
      const changed = db.prepare('UPDATE users SET password=? WHERE id=? AND admin=0').run(password,req.params.id)
      if (!changed.changes) fail(400, '只能重置现有普通成员的密码')
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(req.params.id)
    })
    res.sendStatus(204)
  })
  app.delete('/api/platform/admin/users/:id', (req,res) => {
    const id = req.params.id
    transaction(db, () => {
      const target = db.prepare('SELECT admin,platform_hash FROM users WHERE id=?').get(id)
      if (!target) fail(404, '成员不存在')
      if (target.admin || id === req.user.id) fail(403, '管理员账号不能删除')
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(id)
      db.prepare('DELETE FROM videos WHERE user_id=?').run(id)
      db.prepare('DELETE FROM usage WHERE platform_hash=?').run(target.platform_hash)
      db.prepare('DELETE FROM users WHERE id=?').run(id)
    })
    res.sendStatus(204)
  })
  app.use('/api', (_req,res) => res.status(404).json({ error: '接口不存在' }))
  app.use(express.static(assets, { dotfiles: 'deny', setHeaders(res, file) {
    res.set('X-Content-Type-Options','nosniff')
    if (file.endsWith('.html')) res.set('Cache-Control','no-store')
  } }))
  app.use((err,req,res,next) => {
    if (res.headersSent) return next(err)
    const status = Number(err.status) || 500
    res.status(status).json({ error: status === 500 ? '服务暂时不可用' : err.type === 'entity.parse.failed' ? '请求格式无效' : err.message })
  })
  return app
}
