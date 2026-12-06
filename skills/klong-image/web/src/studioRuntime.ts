import { account, accountStorageKey, connectionFetch, isPlatformBase, isPlatformId, sourceBase, sourceId } from './platform'
import { DEFAULT_BASE_URL, apiUrl, cleanBaseUrl, fetchModelList, responseError } from './providerModels'
import { openDB, type IDBPDatabase } from 'idb'
import JSZip from 'jszip'
import {
  BUILTIN_VIDEO_SPECS,
  classifyModelKind,
  imageModelProtocol,
  isEmbeddingModel,
  inferDetectedGroups,
  isExactImageModel,
  isNanoBananaModel,
  modelQualityOptions,
  normalizeNanoBananaSize,
  updateDynamicModelCatalog,
  videoModelSpec,
  type CatalogModelEntry,
} from './imageModels'
import {
  IMAGE_RATIOS,
  IMAGE_RESOLUTIONS,
  constrainImageSizeValue,
  imageSizeFor,
  imageSizePreset,
  type ImageRatio,
  type ImageResolution,
} from './imageSizes'

export type RuntimeMode = 'local' | 'browser'

export interface StudioRuntime {
  readonly mode: RuntimeMode
  request(path: string, options?: RequestInit): Promise<any>
  archive(payload: Record<string, unknown>): Promise<Blob>
  promptPreview(item: { id: string; preview?: string }): string
  downloadUrl(url: string): string
  dispose(): void
}

type StoredConnection = {
  id: string
  name: string
  base_url: string
  default_model: string
  models: string[]
  video_models?: string[]
  chat_models?: string[]
  all_models?: string[]
  detected_groups?: string[]
  m2a_protocol?: boolean
  models_synced_at: string
  key_hint: string
  key_cipher?: ArrayBuffer
  key_iv?: Uint8Array
  created_at: string
}

type StoredImage = {
  id: string
  media_type?: 'image' | 'video'
  name: string
  bytes: number
  created_at: string
  blob: Blob
  prompt: string
  model: string
  protocol: string
  mode: string
  remote_url?: string
  resolution?: string
  aspect_ratio?: string
  seconds?: number
  connection_id?: string
  connection_name?: string
  width?: number
  height?: number
  duration_seconds?: number
  job_id: string
  batch_id?: string
  size?: string
}

type PromptLibrary = {
  items: Array<Record<string, any>>
  sources: Array<Record<string, any>>
  synced_at: string
  registry?: {
    url?: string
    revision?: string
    generated_at?: string
  }
}

type PromptRegistrySource = {
  id: string
  name: string
  homepage: string
  upstreamUrl: string
  count: number
  path: string
  sha256: string
}

const DB_NAME = 'klong-prompt-studio'
const DB_VERSION = 2
const DEFAULT_MODEL = 'gpt-image-2'
const MAX_INPUT_IMAGES = 16
const MAX_INPUT_BYTES = 20 * 1024 * 1024
const INPUT_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])
const PROMPT_REGISTRY_BASE = 'https://raw.githubusercontent.com/yukkcat/image-prompts/main/dist'
const PROMPT_REGISTRY_MANIFEST_MAX_BYTES = 128 * 1024
const PROMPT_REGISTRY_PAYLOAD_MAX_BYTES = 8 * 1024 * 1024
const PROMPT_REGISTRY_TIMEOUT_MS = 30_000
const PROMPT_REGISTRY_MANIFEST_FIELDS = new Set([
  'schemaVersion', 'generatedAt', 'registryHash', 'total', 'promptsPath', 'sources',
])
const PROMPT_REGISTRY_SOURCE_FIELDS = new Set([
  'id', 'name', 'homepage', 'upstreamUrl', 'count', 'path', 'sha256',
])
const PROMPT_REGISTRY_ITEM_FIELDS = new Set([
  'id', 'sourceId', 'title', 'prompt', 'description', 'coverUrl', 'referenceImageUrls',
  'tags', 'author', 'sourceUrl', 'createdAt', 'imageMode', 'imageModel', 'imageSize', 'imageCount',
])
const PROMPT_REGISTRY_REQUIRED_ITEM_FIELDS = new Set(
  [...PROMPT_REGISTRY_ITEM_FIELDS].filter((field) => !['imageSize', 'imageCount'].includes(field)),
)
const encoder = new TextEncoder()
const decoder = new TextDecoder()

function nowIso() {
  return new Date().toISOString()
}

function randomId() {
  return crypto.randomUUID().replaceAll('-', '')
}

export function deriveSmartJobTitle(prompt: unknown, customFilename: unknown = '', mediaType: 'image' | 'video' = 'image'): string {
  const rawName = String(customFilename || '').trim()
  const generic = new Set(['generated', 'video', 'image', 'output', 'agent-image', 'agent-video', '创作任务', '视频任务', '未命名任务'])
  const isAutoSlug = /^(generated|video|image|output|agent-image|agent-video)(?:[-_][A-Za-z0-9_-]+)+$/i.test(rawName)
  if (rawName && !generic.has(rawName.toLowerCase()) && !isAutoSlug && !/^(创作任务|视频任务|历史任务)\s+[A-Za-z0-9_-]+$/i.test(rawName)) {
    return rawName.slice(0, 48)
  }
  let txt = String(prompt || '').trim()
  txt = txt.replace(/(<Picture\s*\d+>|@图\d+|\*\*|`)/gi, ' ')
  txt = txt.replace(/^(请帮我|帮我|请|麻烦)?(生成|画|制作|创作|渲染|做)(一张|一幅|一个|一段|一组|只|个)?/u, '').trim()
  const firstClause = txt.split(/[\r\n，,。！？!?;；:：—|]+/)[0]?.replace(/\s+/g, ' ').trim() || ''
  if (firstClause) {
    return firstClause.length > 19 ? `${firstClause.slice(0, 18)}…` : firstClause
  }
  return mediaType === 'video' ? '首帧生视频' : '参考图创作'
}

function plainRecord(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function normalizeInputImages(payload: Record<string, any>) {
  let values: unknown[]
  if ('input_images' in payload) {
    if (!Array.isArray(payload.input_images)) throw new Error('input_images 必须是数组')
    values = payload.input_images
  } else {
    values = payload.input_image ? [payload.input_image] : []
  }
  if (values.length > MAX_INPUT_IMAGES) throw new Error(`参考图片最多 ${MAX_INPUT_IMAGES} 张`)

  return values.map((value, index) => {
    if (typeof value !== 'string') throw new Error(`第 ${index + 1} 张参考图片不是有效的数据 URL`)
    const comma = value.indexOf(',')
    const header = comma >= 0 ? value.slice(0, comma).toLowerCase() : ''
    const data = comma >= 0 ? value.slice(comma + 1) : ''
    const mimeType = header.match(/^data:(image\/(?:png|jpeg|webp));base64$/)?.[1] || ''
    if (!INPUT_IMAGE_TYPES.has(mimeType) || !data || data.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) {
      throw new Error(`第 ${index + 1} 张参考图片必须是 PNG、JPEG 或 WebP`)
    }
    const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
    const byteLength = Math.floor(data.length * 3 / 4) - padding
    if (byteLength <= 0 || byteLength > MAX_INPUT_BYTES) {
      throw new Error(`第 ${index + 1} 张参考图片不能超过 ${MAX_INPUT_BYTES / 1024 / 1024} MiB`)
    }
    return value
  })
}

function normalizeGeminiImageConfig(payload: Record<string, any>, size: string) {
  let aspectRatio = String(payload.aspect_ratio || '').trim()
  let imageSize = String(payload.image_size || '').trim().toUpperCase()
  if (aspectRatio.toLowerCase() === 'auto') aspectRatio = ''
  if (imageSize.toLowerCase() === 'auto') imageSize = ''
  if (aspectRatio && !IMAGE_RATIOS.slice(1).includes(aspectRatio as ImageRatio)) {
    throw new Error(`Gemini 不支持 aspect_ratio=${aspectRatio}`)
  }
  if (imageSize && !IMAGE_RESOLUTIONS.slice(1).includes(imageSize as ImageResolution)) {
    throw new Error(`Gemini 不支持 image_size=${imageSize}`)
  }
  const fallback = imageSizePreset(size)
  if (!aspectRatio && fallback.ratio !== 'auto') aspectRatio = fallback.ratio
  if (!imageSize && fallback.resolution !== 'auto') imageSize = fallback.resolution
  return { aspect_ratio: aspectRatio, image_size: imageSize }
}

function exactFields(value: Record<string, any>, expected: Set<string>, label: string) {
  const fields = Object.keys(value)
  if (fields.length !== expected.size || fields.some((field) => !expected.has(field))) {
    throw new Error(`${label}字段与 schema v1 不匹配`)
  }
}

function registryInline(value: unknown, field: string) {
  if (typeof value !== 'string') throw new Error(`提示词 registry 的 ${field} 必须是字符串`)
  return value.trim().replace(/\s+/gu, ' ')
}

function registryMultiline(value: unknown, field: string) {
  if (typeof value !== 'string') throw new Error(`提示词 registry 的 ${field} 必须是字符串`)
  return value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+$/u, ''))
    .join('\n')
    .trim()
}

function registryUrl(value: unknown, field: string, allowEmpty = false) {
  if (typeof value !== 'string') throw new Error(`提示词 registry 的 ${field} 必须是字符串`)
  const raw = value.trim()
  if (!raw && allowEmpty) return ''
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error(`提示词 registry 的 ${field} 不是有效 URL`)
  }
  if (/\s/u.test(raw) || !['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) {
    throw new Error(`提示词 registry 的 ${field} 必须是绝对 HTTP(S) URL`)
  }
  return raw
}

function registryPath(value: unknown) {
  if (typeof value !== 'string') throw new Error('提示词 registry 路径必须是字符串')
  const path = value.replaceAll('\\', '/').replace(/^\/+/, '')
  if (!path || path.split('/').includes('..') || !/^[A-Za-z0-9._/-]+$/.test(path)) {
    throw new Error('提示词 registry 路径无效')
  }
  return path
}

function registryCreatedAt(value: unknown) {
  const createdAt = registryInline(value, 'createdAt')
  if (!createdAt) return ''
  const date = createdAt.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (date) {
    const year = Number(date[1])
    const month = Number(date[2])
    const day = Number(date[3])
    const parsed = new Date(Date.UTC(year, month - 1, day))
    if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
      throw new Error('提示词 registry 的 createdAt 日期无效')
    }
    return createdAt
  }
  const dateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/
  if (!dateTime.test(createdAt) || Number.isNaN(Date.parse(createdAt))) {
    throw new Error('提示词 registry 的 createdAt 必须是日期或 RFC 3339 时间')
  }
  return createdAt
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (plainRecord(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  const serialized = JSON.stringify(value)
  if (serialized === undefined) throw new Error('提示词 registry 包含无法序列化的数据')
  return serialized
}

async function sha256Hex(bytes: Uint8Array) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes).buffer))
  return [...digest].map((value) => value.toString(16).padStart(2, '0')).join('')
}

async function fetchRegistryBytes(path: string, maxBytes: number, force: boolean) {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), PROMPT_REGISTRY_TIMEOUT_MS)
  try {
    const response = await fetch(`${PROMPT_REGISTRY_BASE}/${registryPath(path)}`, {
      cache: force ? 'reload' : 'default',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`提示词 registry 下载失败：HTTP ${response.status}`)
    const declaredLength = response.headers.get('Content-Length')
    if (declaredLength) {
      const length = Number(declaredLength)
      if (!Number.isSafeInteger(length) || length < 0) throw new Error('提示词 registry 返回了无效长度')
      if (length > maxBytes) throw new Error(`提示词 registry 响应超过 ${maxBytes} 字节`)
    }
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.byteLength > maxBytes) throw new Error(`提示词 registry 响应超过 ${maxBytes} 字节`)
    return bytes
  } catch (error: any) {
    if (error?.name === 'AbortError') throw new Error('提示词 registry 下载超时')
    throw error
  } finally {
    window.clearTimeout(timer)
  }
}

function parseRegistryJson(bytes: Uint8Array, label: string) {
  try {
    return JSON.parse(decoder.decode(bytes).replace(/^\uFEFF/u, ''))
  } catch {
    throw new Error(`提示词 registry 的 ${label} 不是有效 JSON`)
  }
}

function normalizeRegistrySource(value: unknown): PromptRegistrySource {
  if (!plainRecord(value)) throw new Error('提示词 registry 的来源必须是对象')
  exactFields(value, PROMPT_REGISTRY_SOURCE_FIELDS, '提示词 registry 来源')
  const id = registryInline(value.id, 'source.id')
  const name = registryInline(value.name, 'source.name')
  const homepage = registryUrl(value.homepage, 'source.homepage')
  const upstreamUrl = registryUrl(value.upstreamUrl, 'source.upstreamUrl')
  const path = registryPath(value.path)
  const sha256 = registryInline(value.sha256, 'source.sha256').toLowerCase()
  if (!/^[a-z0-9-]+$/.test(id) || !name) throw new Error(`提示词 registry 来源无效：${id.slice(0, 80)}`)
  if (!Number.isInteger(value.count) || value.count < 0 || !/^[a-f0-9]{64}$/.test(sha256)) {
    throw new Error(`提示词 registry 来源元数据无效：${id}`)
  }
  return { id, name: name.slice(0, 160), homepage, upstreamUrl, count: value.count, path, sha256 }
}

function normalizeRegistryItem(
  value: unknown,
  source: PromptRegistrySource,
  sortOrder: number,
) {
  if (!plainRecord(value)) throw new Error('提示词 registry 的记录必须是对象')
  const fields = Object.keys(value)
  const unknown = fields.filter((field) => !PROMPT_REGISTRY_ITEM_FIELDS.has(field))
  const missing = [...PROMPT_REGISTRY_REQUIRED_ITEM_FIELDS].filter((field) => !(field in value))
  if (unknown.length) throw new Error(`提示词 registry 记录包含未知字段：${unknown.sort().join(', ')}`)
  if (missing.length) throw new Error(`提示词 registry 记录缺少字段：${missing.sort().join(', ')}`)

  const sourceId = registryInline(value.sourceId, 'sourceId')
  const id = registryInline(value.id, 'id')
  if (sourceId !== source.id || !new RegExp(`^${source.id}:[a-f0-9]{16}$`).test(id)) {
    throw new Error(`提示词 registry 记录的 id/sourceId 无效：${id.slice(0, 120)}`)
  }
  const title = registryInline(value.title, 'title')
  const prompt = registryMultiline(value.prompt, 'prompt')
  const description = registryMultiline(value.description, 'description')
  if (!title || !prompt) throw new Error(`提示词 registry 记录缺少标题或提示词：${id}`)
  const coverUrl = registryUrl(value.coverUrl, 'coverUrl', true)
  const sourceUrl = registryUrl(value.sourceUrl, 'sourceUrl')

  if (!Array.isArray(value.referenceImageUrls)) throw new Error('提示词 registry 的 referenceImageUrls 必须是数组')
  const references = value.referenceImageUrls.map((url: unknown) => registryUrl(url, 'referenceImageUrls[]'))
  if (new Set(references).size !== references.length) throw new Error('提示词 registry 的参考图 URL 必须唯一')

  if (!Array.isArray(value.tags)) throw new Error('提示词 registry 的 tags 必须是数组')
  const tags = value.tags.map((tag: unknown) => registryInline(tag, 'tags[]'))
  if (tags.some((tag: string) => !tag) || new Set(tags).size !== tags.length) {
    throw new Error('提示词 registry 的 tags 必须是非空且唯一的字符串')
  }

  const imageMode = registryInline(value.imageMode, 'imageMode')
  if (!['', 'generate', 'edit'].includes(imageMode)) throw new Error(`提示词 registry 的 imageMode 无效：${id}`)
  const imageModel = registryInline(value.imageModel, 'imageModel')
  const result: Record<string, any> = {
    id,
    title: title.slice(0, 160),
    description: description.slice(0, 500),
    prompt,
    category: (tags[0] || '').slice(0, 80),
    sub_category: (tags[1] || '').slice(0, 80),
    preview: coverUrl.slice(0, 1200),
    author: registryInline(value.author, 'author').slice(0, 120),
    source_id: source.id,
    source_name: source.name,
    source_homepage: source.homepage,
    source_url: sourceUrl.slice(0, 1200),
    reference_image_urls: references.slice(0, 12),
    tags: tags.slice(0, 24),
    image_mode: imageMode,
    image_model: imageModel.slice(0, 80),
    created_at: registryCreatedAt(value.createdAt),
    sort_order: sortOrder,
  }
  if ('imageSize' in value) {
    const imageSize = registryInline(value.imageSize, 'imageSize')
    if (!imageSize) throw new Error(`提示词 registry 的 imageSize 不能为空：${id}`)
    result.image_size = imageSize.slice(0, 40)
  }
  if ('imageCount' in value) {
    if (!Number.isInteger(value.imageCount) || value.imageCount < 1) {
      throw new Error(`提示词 registry 的 imageCount 无效：${id}`)
    }
    result.image_count = value.imageCount
  }
  return result
}

async function fetchPromptRegistry(force = false): Promise<PromptLibrary> {
  const started = performance.now()
  const manifestBytes = await fetchRegistryBytes('manifest.json', PROMPT_REGISTRY_MANIFEST_MAX_BYTES, force)
  const manifest = parseRegistryJson(manifestBytes, 'manifest')
  if (!plainRecord(manifest)) throw new Error('提示词 registry manifest 必须是对象')
  exactFields(manifest, PROMPT_REGISTRY_MANIFEST_FIELDS, '提示词 registry manifest')
  if (manifest.schemaVersion !== 1) throw new Error(`不支持的提示词 registry schema：${String(manifest.schemaVersion)}`)
  const revision = registryInline(manifest.registryHash, 'registryHash').toLowerCase()
  const generatedAt = registryInline(manifest.generatedAt, 'generatedAt')
  const promptsPath = registryPath(manifest.promptsPath)
  if (!/^[a-f0-9]{64}$/.test(revision) || !generatedAt) throw new Error('提示词 registry manifest 缺少有效版本')
  if (!Array.isArray(manifest.sources) || !manifest.sources.length) throw new Error('提示词 registry manifest 没有来源')
  const sources = manifest.sources.map(normalizeRegistrySource)
  if (new Set(sources.map((source) => source.id)).size !== sources.length) {
    throw new Error('提示词 registry manifest 包含重复来源')
  }
  if (!Number.isInteger(manifest.total) || manifest.total < 0
      || manifest.total !== sources.reduce((total, source) => total + source.count, 0)) {
    throw new Error('提示词 registry manifest 总数与来源计数不一致')
  }

  const promptBytes = await fetchRegistryBytes(promptsPath, PROMPT_REGISTRY_PAYLOAD_MAX_BYTES, force)
  const canonicalSources = encoder.encode(canonicalJson(manifest.sources))
  const revisionInput = new Uint8Array(canonicalSources.byteLength + promptBytes.byteLength)
  revisionInput.set(canonicalSources)
  revisionInput.set(promptBytes, canonicalSources.byteLength)
  if (await sha256Hex(revisionInput) !== revision) throw new Error('提示词 registry manifest 与提示词快照哈希不一致')

  const rawItems = parseRegistryJson(promptBytes, '提示词快照')
  if (!Array.isArray(rawItems) || rawItems.length !== manifest.total) {
    throw new Error('提示词 registry 快照数量与 manifest 不一致')
  }
  const sourceById = new Map(sources.map((source) => [source.id, source]))
  const sourceCounts = new Map(sources.map((source) => [source.id, 0]))
  const seenIds = new Set<string>()
  const items = rawItems.map((rawItem) => {
    const sourceId = plainRecord(rawItem) && typeof rawItem.sourceId === 'string' ? rawItem.sourceId : ''
    const source = sourceById.get(sourceId)
    if (!source) throw new Error(`提示词 registry 记录引用了未知来源：${sourceId.slice(0, 80)}`)
    const sortOrder = sourceCounts.get(sourceId) || 0
    const item = normalizeRegistryItem(rawItem, source, sortOrder)
    if (seenIds.has(item.id)) throw new Error(`提示词 registry 记录 ID 重复：${item.id}`)
    seenIds.add(item.id)
    sourceCounts.set(sourceId, sortOrder + 1)
    return item
  })
  for (const source of sources) {
    if (sourceCounts.get(source.id) !== source.count) throw new Error(`提示词 registry 来源计数不一致：${source.id}`)
  }
  const syncedAt = nowIso()
  const fetchMs = Math.max(0, Math.round(performance.now() - started))
  return {
    items,
    sources: sources.map((source) => ({
      id: source.id,
      name: source.name,
      adapter: 'registry',
      url: source.upstreamUrl,
      homepage: source.homepage,
      registry_path: source.path,
      count: source.count,
      sha256: source.sha256,
      status: 'ready',
      error: '',
      synced_at: syncedAt,
      fetch_ms: fetchMs,
    })),
    synced_at: syncedAt,
    registry: { url: PROMPT_REGISTRY_BASE, revision, generated_at: generatedAt },
  }
}

function nonnegativeInteger(value: unknown, fallback = 0) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : fallback
}

function continuationState(job?: Record<string, any>) {
  if (!job) {
    const result = { requested: 0, succeeded: 0, failed: 0, duration_seconds: 0, images: [], failures: [], batches: [] }
    return { result, batches: [] as Array<Record<string, any>> }
  }
  const rawResult = job.result && typeof job.result === 'object' ? structuredClone(job.result) : {}
  const images = Array.isArray(rawResult.images) ? rawResult.images.map((image: any) => ({ ...image })) : []
  const failures = Array.isArray(rawResult.failures) ? rawResult.failures.map((failure: any) => ({ ...failure })) : []
  const requested = nonnegativeInteger(rawResult.requested, nonnegativeInteger(job.count, images.length + failures.length))
  const legacyBatchId = String(job.batch_id || `${job.id || 'legacy'}-initial`)
  images.forEach((image: Record<string, any>, index: number) => {
    image.index ||= index + 1
    image.batch_index ||= index + 1
    image.batch_id ||= legacyBatchId
    image.prompt ??= String(job.prompt || '')
    image.model ??= String(job.model || '')
    image.size ??= String(job.size || '')
    image.mode ??= String(rawResult.mode || job.mode || '')
    image.protocol ??= String(rawResult.protocol || job.protocol || '')
    image.connection_id ??= String(job.connection_id || '')
    image.connection_name ??= String(job.connection_name || '')
    image.created_at ??= String(job.completed_at || job.created_at || '')
  })
  let batches = Array.isArray(rawResult.batches) ? rawResult.batches.map((batch: any) => ({ ...batch })) : []
  if (!batches.length && (requested || images.length || failures.length)) {
    batches = [{
      id: legacyBatchId,
      status: String(job.status || 'completed'),
      created_at: String(job.created_at || ''),
      completed_at: String(job.completed_at || ''),
      prompt: String(job.prompt || ''),
      model: String(job.model || ''),
      size: String(job.size || ''),
      mode: String(rawResult.mode || job.mode || ''),
      protocol: String(rawResult.protocol || job.protocol || ''),
      connection_id: String(job.connection_id || ''),
      connection_name: String(job.connection_name || ''),
      count: requested,
      concurrency: nonnegativeInteger(job.concurrency, 1),
      succeeded: nonnegativeInteger(rawResult.succeeded, images.length),
      failed: nonnegativeInteger(rawResult.failed, failures.length),
      duration_seconds: Number(rawResult.duration_seconds || 0),
    }]
  }
  const result = {
    ...rawResult,
    requested,
    succeeded: nonnegativeInteger(rawResult.succeeded, images.length),
    failed: nonnegativeInteger(rawResult.failed, failures.length),
    duration_seconds: Number(rawResult.duration_seconds || 0),
    images,
    failures,
    batches,
  }
  delete result.current_batch
  return { result, batches }
}

function mergeGenerationBatch(
  previousResult: Record<string, any>,
  previousBatches: Array<Record<string, any>>,
  batch: Record<string, any>,
  batchResult: Record<string, any>,
  status: string,
) {
  const previousImages = Array.isArray(previousResult.images) ? previousResult.images.map((image: any) => ({ ...image })) : []
  const previousFailures = Array.isArray(previousResult.failures) ? previousResult.failures.map((failure: any) => ({ ...failure })) : []
  const offset = previousImages.reduce((maximum: number, image: any) => Math.max(maximum, nonnegativeInteger(image.index)), 0)
  const currentImages = (Array.isArray(batchResult.images) ? batchResult.images : []).map((rawImage: any, index: number) => ({
    ...rawImage,
    index: offset + index + 1,
    batch_index: nonnegativeInteger(rawImage.index, index + 1) || index + 1,
    batch_id: batch.id,
    prompt: batch.prompt,
    model: batch.model,
    size: batch.size,
    mode: batchResult.mode || batch.mode || '',
    protocol: batchResult.protocol || batch.protocol || '',
    connection_id: batch.connection_id || '',
    connection_name: batch.connection_name || '',
    created_at: rawImage.created_at || batch.completed_at || batch.created_at || '',
  }))
  const currentFailures = (Array.isArray(batchResult.failures) ? batchResult.failures : []).map((rawFailure: any, index: number) => ({
    ...rawFailure,
    index: nonnegativeInteger(rawFailure.index, index + 1) || index + 1,
    batch_id: batch.id,
  }))
  const currentSucceeded = nonnegativeInteger(batchResult.succeeded, currentImages.length)
  const currentFailed = nonnegativeInteger(batchResult.failed, currentFailures.length)
  const batchSummary = {
    ...batch,
    status,
    protocol: batchResult.protocol || batch.protocol || '',
    mode: batchResult.mode || batch.mode || '',
    succeeded: currentSucceeded,
    failed: currentFailed,
    duration_seconds: Number(batchResult.duration_seconds || 0),
  }
  return {
    protocol: batchResult.protocol || batch.protocol || previousResult.protocol || '',
    mode: batchResult.mode || batch.mode || previousResult.mode || '',
    model: batch.model,
    requested: nonnegativeInteger(previousResult.requested) + nonnegativeInteger(batch.count),
    concurrency: batch.concurrency || 1,
    succeeded: nonnegativeInteger(previousResult.succeeded, previousImages.length) + currentSucceeded,
    failed: nonnegativeInteger(previousResult.failed, previousFailures.length) + currentFailed,
    duration_seconds: Math.round((Number(previousResult.duration_seconds || 0) + Number(batchResult.duration_seconds || 0)) * 10) / 10,
    images: [...previousImages, ...currentImages],
    failures: [...previousFailures, ...currentFailures],
    batches: [...previousBatches.map((item) => ({ ...item })), batchSummary],
    current_batch: batchSummary,
  }
}

function parseBody(options: RequestInit) {
  if (!options.body) return {}
  if (typeof options.body !== 'string') throw new Error('浏览器运行时只接受 JSON 请求')
  return JSON.parse(options.body)
}

async function dataUrlToBlob(value: string) {
  const response = await fetch(value)
  return response.blob()
}

async function inputImageBlob(value: string, index: number) {
  const blob = await dataUrlToBlob(value)
  if (!INPUT_IMAGE_TYPES.has(blob.type) || !blob.size || blob.size > MAX_INPUT_BYTES) {
    throw new Error(`第 ${index + 1} 张参考图片无效或超过 ${MAX_INPUT_BYTES / 1024 / 1024} MiB`)
  }
  return blob
}

function httpUrl(value: unknown) {
  const raw = String(value || '').trim()
  try {
    const parsed = new URL(raw)
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : ''
  } catch {
    return ''
  }
}

type GeminiImageReference =
  | { kind: 'url'; url: string }
  | { kind: 'inline'; data: string; mimeType: string }

function geminiImageReference(data: any): GeminiImageReference | null {
  const candidates = Array.isArray(data?.candidates) ? data.candidates : []
  const parts = candidates.flatMap((candidate: any) => (
    Array.isArray(candidate?.content?.parts) ? candidate.content.parts : []
  ))

  // Tier 1: Structured file_data.file_uri or inline_data.data
  for (const part of parts) {
    const file = part?.fileData || part?.file_data
    const url = httpUrl(file?.fileUri || file?.file_uri)
    if (url) return { kind: 'url', url }
    const inline = part?.inlineData || part?.inline_data
    if (inline?.data) {
      return {
        kind: 'inline',
        data: String(inline.data).replace(/\s+/g, ''),
        mimeType: String(inline.mimeType || inline.mime_type || 'image/png'),
      }
    }
  }

  // Tier 2 & 3: Markdown link or bare URL in text parts
  const markdownImage = /!\[[^\]]*\]\(\s*<?(https?:\/\/[^)\s>]+)>?\s*\)/i
  const bareUrl = /(https?:\/\/[^\s<>"')]+)/i
  for (const part of parts) {
    if (typeof part?.text !== 'string' || !part.text.trim()) continue
    const mdMatch = part.text.match(markdownImage)
    const mdUrl = httpUrl(mdMatch?.[1])
    if (mdUrl) return { kind: 'url', url: mdUrl }
    const rawMatch = part.text.match(bareUrl)
    const rawUrl = httpUrl(rawMatch?.[1]?.replace(/[.,;\]]+$/, ''))
    if (rawUrl) return { kind: 'url', url: rawUrl }
  }
  return null
}

function imageMimeFromBytes(bytes: Uint8Array, fallback = '') {
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) return 'image/png'
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg'
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp'
  if (bytes.length >= 6 && ['GIF87a', 'GIF89a'].includes(String.fromCharCode(...bytes.slice(0, 6)))) return 'image/gif'
  if (bytes.length >= 5) {
    const head = decoder.decode(bytes.slice(0, Math.min(bytes.length, 256))).trimStart().toLowerCase()
    if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'image/svg+xml'
  }
  return fallback.startsWith('image/') ? fallback : 'image/png'
}

function blobFromBase64(value: string, mime = '') {
  const cleaned = value.replace(/\s+/g, '')
  const binary = atob(cleaned)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return new Blob([bytes], { type: imageMimeFromBytes(bytes, mime) })
}

async function imageDimensions(blob: Blob): Promise<{ width?: number; height?: number }> {
  try {
    const bitmap = await createImageBitmap(blob)
    const dimensions = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return dimensions
  } catch {
    return {}
  }
}

class LocalRuntime implements StudioRuntime {
  readonly mode = 'local' as const

  constructor(private token: string) {}

  private async refreshToken(): Promise<boolean> {
    try {
      const res = await fetch('/api/token', { cache: 'no-store' })
      if (res.ok) {
        const data = await res.json()
        if (data?.token) {
          this.token = String(data.token)
          return true
        }
      }
      const htmlRes = await fetch('/', { cache: 'no-store' })
      if (htmlRes.ok) {
        const html = await htmlRes.text()
        const matched = html.match(/name="klong-token"\s+content="([^"]+)"/i)
        if (matched?.[1] && matched[1] !== '__KLONG_TOKEN__') {
          this.token = matched[1]
          return true
        }
      }
    } catch {}
    return false
  }

  async request(path: string, options: RequestInit = {}, retried = false): Promise<any> {
    const response = await fetch(path, {
      ...options,
      headers: { ...(options.headers || {}), 'X-Klong-Token': this.token },
    })
    if (response.status === 403 && !retried && (await this.refreshToken())) {
      return this.request(path, options, true)
    }
    const ctype = (response.headers.get('Content-Type') || '').toLowerCase()
    if (!ctype.includes('application/json')) {
      if (!response.ok) throw await responseError(response)
      const rawText = await response.text()
      try {
        return JSON.parse(rawText)
      } catch {
        throw new Error('本地服务返回了非 JSON 响应，请刷新页面重试')
      }
    }
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`)
    return data
  }

  async archive(payload: Record<string, unknown>, retried = false): Promise<Blob> {
    const response = await fetch('/api/gallery/archive', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Klong-Token': this.token },
      body: JSON.stringify(payload),
    })
    if (response.status === 403 && !retried && (await this.refreshToken())) {
      return this.archive(payload, true)
    }
    if (!response.ok) throw await responseError(response)
    return response.blob()
  }

  promptPreview(item: { id: string; preview?: string }) {
    return item.preview || `/api/preview?id=${encodeURIComponent(item.id)}`
  }

  downloadUrl(url: string) {
    return `${url}${url.includes('?') ? '&' : '?'}download=1`
  }

  dispose() {}
}

class BrowserRuntime implements StudioRuntime {
  readonly mode = 'browser' as const
  private readonly ownerId = account?.id
  private db!: IDBPDatabase
  private promptLibrary?: PromptLibrary
  private catalogCache?: { base_url: string; fetched_at: number; groups: Record<string, string>; models: CatalogModelEntry[] }
  private readonly objectUrls = new Map<string, string>()
  private readonly activeJobs = new Set<string>()
  private readonly agentAborters = new Map<string, AbortController>()
  private readonly pendingApprovals = new Map<string, { sessionId: string; resolve: (val: any) => void }>()

  async initialize() {
    this.db = await openDB(accountStorageKey(DB_NAME), DB_VERSION, {
      upgrade(database) {
        if (!database.objectStoreNames.contains('settings')) database.createObjectStore('settings')
        if (!database.objectStoreNames.contains('connections')) database.createObjectStore('connections', { keyPath: 'id' })
        if (!database.objectStoreNames.contains('jobs')) database.createObjectStore('jobs', { keyPath: 'id' })
        if (!database.objectStoreNames.contains('images')) database.createObjectStore('images', { keyPath: 'id' })
        if (!database.objectStoreNames.contains('agent_sessions')) database.createObjectStore('agent_sessions', { keyPath: 'id' })
      },
    })
    await this.syncPlatformConnections()
    await this.failInterruptedJobs()
    void navigator.storage?.persist?.().catch(() => false)
    await this.catalogSnapshot(false).catch(() => null)
    return this
  }

  private async syncPlatformConnections() {
    if (account) {
      const legacy = account.provider
      const sources = legacy.sources ?? (legacy.configured ? [{ id: 1, name: '平台提供', models: legacy.models }] : [])
      const tx = this.db.transaction('connections', 'readwrite')
      const live = new Set(sources.map(s => sourceId(s.id)))
      for (const id of await tx.store.getAllKeys()) {
        if (isPlatformId(id) && !live.has(String(id))) await tx.store.delete(id)
      }
      for (const source of sources) {
        const models = source.models
        const chatModels = models.chat.filter(id => !isEmbeddingModel(id))
        const record: StoredConnection = {
          id: sourceId(source.id), name: source.name, base_url: sourceBase(source.id), default_model: models.image[0] || '',
          models: models.image, video_models: models.video, chat_models: chatModels,
          all_models: [...models.image, ...models.video, ...chatModels],
          created_at: '', models_synced_at: nowIso(), key_hint: '',
        }
        await tx.store.put(record)
      }
      await tx.done
    }
  }

  dispose() {
    for (const url of this.objectUrls.values()) URL.revokeObjectURL(url)
    this.objectUrls.clear()
    this.db?.close()
  }

  promptPreview(item: { preview?: string }) {
    return item.preview || ''
  }

  downloadUrl(url: string) {
    return url
  }

  async request(path: string, options: RequestInit = {}) {
    const url = new URL(path, window.location.origin)
    const method = String(options.method || 'GET').toUpperCase()
    const payload = method === 'GET' ? {} : parseBody(options)

    if (method === 'GET' && url.pathname === '/api/health') return { ok: true, mode: 'browser' }
    if (url.pathname === '/api/agent/runtimes') {
      return {
        runtimes: this.browserAgentRuntimes(),
        setup_prompts: this.browserSetupPrompts(),
      }
    }
    if (method === 'GET' && url.pathname === '/api/catalog') return this.catalogSnapshot(false)
    if (method === 'POST' && url.pathname === '/api/catalog/sync') return this.catalogSnapshot(true)
    if (method === 'POST' && url.pathname === '/api/platform/connections/refresh') {
      await this.syncPlatformConnections()
      return this.settingsSnapshot()
    }
    if (method === 'GET' && url.pathname === '/api/settings') return this.settingsSnapshot()
    if (method === 'POST' && url.pathname === '/api/settings/keyring') return this.setKeyringOptions(payload)
    if (method === 'GET' && url.pathname === '/api/storage') return this.storageSnapshot()
    if (method === 'POST' && url.pathname === '/api/storage') return this.storageAction(payload)
    if (method === 'GET' && url.pathname === '/api/library') return this.librarySnapshot()
    if (method === 'GET' && url.pathname === '/api/prompts') return this.promptPage(url.searchParams)
    if (method === 'POST' && url.pathname === '/api/refresh') return this.refreshLibrary()
    if (method === 'POST' && url.pathname === '/api/settings/test') return this.testConnection(payload)
    if (method === 'POST' && url.pathname === '/api/connections') return this.saveConnection('', payload)
    if (method === 'GET' && url.pathname === '/api/gallery') return this.galleryPage(url.searchParams)
    if (method === 'POST' && url.pathname === '/api/gallery/upload') return this.uploadGalleryImage(payload)
    if (method === 'POST' && url.pathname === '/api/gallery/action') return this.galleryAction(payload)
    if (method === 'GET' && url.pathname === '/api/jobs') return this.jobHistory(url.searchParams)
    if (method === 'POST' && url.pathname === '/api/jobs') return this.createJob(payload)
    if (method === 'GET' && url.pathname === '/api/agent/sessions') return this.agentSessions()
    if (method === 'POST' && url.pathname === '/api/agent/chat') return this.agentChat(payload)

    const agentMatch = url.pathname.match(/^\/api\/agent\/sessions\/([A-Za-z0-9_-]+)(?:\/(delete|cancel|approve))?$/)
    if (method === 'GET' && agentMatch && !agentMatch[2]) return this.getAgentSession(agentMatch[1])
    if (method === 'POST' && agentMatch?.[2] === 'delete') return this.deleteAgentSession(agentMatch[1])
    if (method === 'POST' && agentMatch?.[2] === 'cancel') return this.cancelAgentSession(agentMatch[1])
    if (method === 'POST' && agentMatch?.[2] === 'approve') return this.approveAgentSession(agentMatch[1], payload)

    const connectionMatch = url.pathname.match(/^\/api\/connections\/([A-Za-z0-9_-]+)(?:\/(activate|delete))?$/)
    if (method === 'POST' && connectionMatch) {
      const [, connectionId, action] = connectionMatch
      if (action === 'activate') return this.activateConnection(connectionId)
      if (action === 'delete') return this.deleteConnection(connectionId)
      return this.saveConnection(connectionId, payload)
    }
    const jobMatch = url.pathname.match(/^\/api\/jobs\/([A-Za-z0-9_-]+)(?:\/(delete))?$/)
    if (method === 'GET' && jobMatch && !jobMatch[2]) return this.getJob(jobMatch[1])
    if (method === 'POST' && jobMatch?.[2] === 'delete') return this.deleteJobHistory(jobMatch[1])

    throw new Error(`浏览器运行时不支持 ${method} ${url.pathname}`)
  }

  private async catalogSnapshot(force = false) {
    const snap = await this.settingsSnapshot()
    const baseUrl = cleanBaseUrl(snap.base_url || DEFAULT_BASE_URL)
    if (isPlatformBase(baseUrl)) {
      return { base_url: baseUrl, fetched_at: Date.now(), models: [], groups: {}, video_specs: BUILTIN_VIDEO_SPECS }
    }
    if (this.catalogCache && !force && this.catalogCache.base_url === baseUrl && Date.now() - this.catalogCache.fetched_at < 3600_000) {
      return { ...this.catalogCache, video_specs: BUILTIN_VIDEO_SPECS }
    }
    try {
      let resp: Response | null = null
      if (baseUrl === DEFAULT_BASE_URL) {
        try {
          const proxyResp = await fetch('/api/klong-pricing', { credentials: 'omit', headers: { Accept: 'application/json' } })
          if (proxyResp.ok && (proxyResp.headers.get('Content-Type') || '').toLowerCase().includes('json')) {
            resp = proxyResp
          }
        } catch {}
      }
      if (!resp) {
        resp = await fetch(`${baseUrl}/api/pricing`, { credentials: 'omit', headers: { Accept: 'application/json' } })
      }
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      const raw = await resp.json()
      const groups: Record<string, string> = {}
      if (plainRecord(raw?.usable_group)) {
        for (const [k, v] of Object.entries(raw.usable_group)) {
          if (k && k.toLowerCase() !== 'auto') groups[k.trim()] = String(v || '').trim()
        }
      }
      const models: CatalogModelEntry[] = []
      for (const item of Array.isArray(raw?.data) ? raw.data : []) {
        if (!plainRecord(item) || !item.model_name) continue
        const id = String(item.model_name).trim()
        const tags = String(item.tags || '').split(/[,，/]+/).map((s) => s.trim()).filter(Boolean)
        const endpoints = Array.isArray(item.supported_endpoint_types) ? item.supported_endpoint_types.map((s: any) => String(s).toLowerCase()) : []
        const enableGroups = Array.isArray(item.enable_groups) ? item.enable_groups.map((s: any) => String(s).trim()).filter(Boolean) : []
        for (const g of enableGroups) if (!(g in groups)) groups[g] = ''
        const desc = String(item.description || '').trim()
        const lowerId = id.toLowerCase()
        const textOnly = desc.includes('仅支持文本') || (lowerId.startsWith('gpt-') && !lowerId.startsWith('gpt-image-') && !endpoints.includes('image-generation'))
        const isVideo = tags.some((t) => t.includes('视频')) || enableGroups.some((g) => g.includes('视频')) || classifyModelKind(id) === 'video'
        const isImage = !isVideo && !textOnly && (tags.some((t) => t.includes('画图')) || endpoints.includes('image-generation') || classifyModelKind(id) === 'image')
        const kind = isVideo ? 'video' : isImage ? 'image' : 'chat'
        const forceOpenai = desc.toLowerCase().includes('仅支持 openai') || (endpoints.includes('image-generation') && !endpoints.includes('gemini'))
        const protocol = isVideo
          ? 'openai-video'
          : isImage
            ? (!forceOpenai && lowerId.startsWith('gemini-') ? 'gemini' : 'openai')
            : (endpoints.includes('anthropic') && !endpoints.includes('openai') ? 'anthropic' : 'openai')
        models.push({
          id,
          kind,
          protocol,
          groups: enableGroups,
          endpoints,
          tags,
          description: String(item.description || '').trim(),
          ...(isVideo ? { video_spec: videoModelSpec(id) } : {}),
        })
      }
      updateDynamicModelCatalog(models)
      this.catalogCache = { base_url: baseUrl, fetched_at: Date.now(), groups, models }
      return { ...this.catalogCache, video_specs: BUILTIN_VIDEO_SPECS }
    } catch {
      const fallbackModels: CatalogModelEntry[] = Object.entries(BUILTIN_VIDEO_SPECS).map(([id, spec]) => ({
        id,
        kind: 'video',
        protocol: 'openai-video',
        groups: ['视频分组'],
        endpoints: ['openai'],
        tags: ['文生视频', '图生视频'],
        description: spec.label,
        video_spec: spec,
      }))
      return { base_url: baseUrl, fetched_at: 0, groups: {}, models: fallbackModels, video_specs: BUILTIN_VIDEO_SPECS }
    }
  }

  async archive(payload: Record<string, unknown>) {
    const selected = await this.selectedImages(payload)
    const zip = new JSZip()
    const names = new Set<string>()
    for (const image of selected) {
      let name = image.name
      let sequence = 2
      while (names.has(name.toLocaleLowerCase())) {
        const dot = image.name.lastIndexOf('.')
        const stem = dot > 0 ? image.name.slice(0, dot) : image.name
        const suffix = dot > 0 ? image.name.slice(dot) : ''
        name = `${stem}-${sequence}${suffix}`
        sequence += 1
      }
      names.add(name.toLocaleLowerCase())
      zip.file(name, image.blob)
    }
    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } })
  }

  private async cryptoKey() {
    let key = await this.db.get('settings', 'crypto-key') as CryptoKey | undefined
    if (!key) {
      key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
      await this.db.put('settings', key, 'crypto-key')
    }
    return key
  }

  private async encryptKey(value: string) {
    const key = await this.cryptoKey()
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(value))
    return { key_cipher: cipher, key_iv: iv, key_hint: `••••${value.slice(-4)}` }
  }

  private async decryptKey(connection: StoredConnection) {
    if (!connection.key_cipher || !connection.key_iv) return ''
    try {
      const key = await this.cryptoKey()
      const iv = new Uint8Array(connection.key_iv)
      const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, connection.key_cipher)
      return decoder.decode(clear)
    } catch {
      return ''
    }
  }

  private connectionPublic(connection: StoredConnection) {
    const managed = Boolean(account && isPlatformId(connection.id))
    const configured = managed || Boolean(connection.key_cipher && connection.key_iv)
    return {
      id: connection.id,
      name: connection.name,
      base_url: connection.base_url,
      default_model: connection.default_model,
      models: connection.models || [],
      video_models: connection.video_models || [],
      chat_models: connection.chat_models || [],
      all_models: connection.all_models || [],
      detected_groups: connection.detected_groups || [],
      m2a_protocol: Boolean(connection.m2a_protocol),
      models_synced_at: connection.models_synced_at || '',
      key_configured: configured,
      key_source: managed ? 'platform' : configured ? 'browser' : 'none',
      key_hint: configured ? connection.key_hint : '',
      persistent_secret_storage: true,
      readonly: managed,
    }
  }

  private async setKeyringOptions(payload: Record<string, any>) {
    if ('auto_route_groups' in payload) {
      await this.db.put('settings', Boolean(payload.auto_route_groups), 'auto-route-groups')
    }
    return this.settingsSnapshot()
  }

  private async settingsSnapshot() {
    const stored = (await this.db.getAll('connections') as StoredConnection[])
      .sort((left, right) => left.created_at.localeCompare(right.created_at))

    const usedNames = new Set<string>(
      stored
        .map((c) => String(c.name || '').trim())
        .filter((n) => n && !/^(默认密钥|默认连接|密钥\s*\d+)$/.test(n)),
    )
    for (const rec of stored) {
      const allIds = [...(rec.all_models || []), ...(rec.models || []), ...(rec.video_models || []), ...(rec.chat_models || [])]
      if (!allIds.length) continue
      const inferred = rec.detected_groups?.length ? rec.detected_groups : inferDetectedGroups(allIds)
      let dirty = false
      if (inferred.length && !(rec.detected_groups?.length)) {
        rec.detected_groups = inferred
        dirty = true
      }
      const trimmedName = String(rec.name || '').trim()
      if (inferred[0] && /^(默认密钥|默认连接|密钥\s*\d+)$/.test(trimmedName)) {
        const baseGroup = inferred[0]
        let candidate = baseGroup
        let seq = 2
        while (usedNames.has(candidate)) {
          candidate = `${baseGroup} ${seq}`
          seq += 1
        }
        rec.name = candidate
        usedNames.add(candidate)
        dirty = true
      } else if (trimmedName) {
        usedNames.add(trimmedName)
      }
      if (dirty) {
        await this.db.put('connections', rec)
      }
    }

    const connections = stored.map((connection) => this.connectionPublic(connection))
    let activeId = String(await this.db.get('settings', 'active-connection-id') || '')
    const savedAutoRoute = await this.db.get('settings', 'auto-route-groups')
    const autoRoute = savedAutoRoute === undefined ? true : Boolean(savedAutoRoute)
    if (!connections.some((connection) => connection.id === activeId)) {
      activeId = connections[0]?.id || ''
      if (activeId) await this.db.put('settings', activeId, 'active-connection-id')
    }
    const fallback = {
      id: '', name: '未配置', base_url: DEFAULT_BASE_URL, default_model: DEFAULT_MODEL,
      models: [], video_models: [], chat_models: [], all_models: [], detected_groups: [],
      m2a_protocol: false, models_synced_at: '', key_configured: false, key_source: 'none', key_hint: '',
      persistent_secret_storage: true, readonly: false,
    }
    const active = connections.find((connection) => connection.id === activeId) || fallback

    const image_models: string[] = []
    const video_models: string[] = []
    const chat_models: string[] = []
    const model_owners: Record<string, { id: string; name: string }> = {}
    for (const c of connections) {
      if (!c.key_configured) continue
      for (const m of c.models || []) {
        if (!image_models.includes(m)) image_models.push(m)
        model_owners[m] ||= { id: c.id, name: c.name }
      }
      for (const m of c.video_models || []) {
        if (!video_models.includes(m)) video_models.push(m)
        model_owners[m] ||= { id: c.id, name: c.name }
      }
      for (const m of c.chat_models || []) {
        if (!chat_models.includes(m)) chat_models.push(m)
        model_owners[m] ||= { id: c.id, name: c.name }
      }
    }

    return {
      schema_version: 3,
      runtime: 'browser',
      auto_route_groups: autoRoute,
      active_connection_id: activeId,
      active_connection: active,
      connections,
      keyring: { image_models, video_models, chat_models, model_owners },
      base_url: active.base_url,
      default_model: active.default_model,
      key_configured: active.key_configured,
      key_source: active.key_source,
      key_hint: active.key_hint,
      persistent_secret_storage: true,
      models: active.models,
    }
  }

  private async saveConnection(connectionId: string, payload: Record<string, any>) {
    if (account && isPlatformId(connectionId)) throw new Error('平台连接由管理员配置')
    const current = connectionId ? await this.db.get('connections', connectionId) as StoredConnection | undefined : undefined
    const name = String(payload.name || current?.name || '').trim()
    if (!name || name.length > 60) throw new Error('连接名称不能为空且不能超过 60 个字符')
    const defaultModel = String(payload.default_model || current?.default_model || DEFAULT_MODEL).trim()
    if (!defaultModel || defaultModel.length > 120) throw new Error('默认模型不能为空且不能超过 120 个字符')
    const uniq = (v: unknown, fb: string[] = []) => Array.isArray(v) ? [...new Set(v.map(String).filter(Boolean))] : fb
    const base = cleanBaseUrl(payload.base_url || current?.base_url)
    if (current?.key_cipher && base !== current.base_url && !String(payload.api_key || '').trim() && !payload.clear_api_key) {
      throw new Error('更换供应商地址时，请填写对应的新密钥')
    }
    const record: StoredConnection = {
      id: current?.id || randomId().slice(0, 12),
      name,
      base_url: base,
      default_model: defaultModel,
      models: uniq(payload.models, current?.models || []),
      video_models: uniq(payload.video_models, current?.video_models || []),
      chat_models: uniq(payload.chat_models, current?.chat_models || []),
      all_models: uniq(payload.all_models, current?.all_models || []),
      detected_groups: uniq(payload.detected_groups, current?.detected_groups || []),
      m2a_protocol: 'm2a_protocol' in payload ? Boolean(payload.m2a_protocol) : Boolean(current?.m2a_protocol),
      models_synced_at: Array.isArray(payload.models) || Array.isArray(payload.all_models) ? nowIso() : current?.models_synced_at || '',
      key_hint: current?.key_hint || '',
      key_cipher: current?.key_cipher,
      key_iv: current?.key_iv,
      created_at: current?.created_at || nowIso(),
    }
    if (payload.clear_api_key) {
      delete record.key_cipher
      delete record.key_iv
      record.key_hint = ''
    } else if (String(payload.api_key || '').trim()) {
      Object.assign(record, await this.encryptKey(String(payload.api_key).trim()))
    }
    await this.db.put('connections', record)
    if (!connectionId || payload.activate) await this.db.put('settings', record.id, 'active-connection-id')
    return this.settingsSnapshot()
  }

  private async activateConnection(connectionId: string) {
    const connection = await this.db.get('connections', connectionId)
    if (!connection) throw new Error('连接不存在')
    await this.db.put('settings', connectionId, 'active-connection-id')
    return this.settingsSnapshot()
  }

  private async deleteConnection(connectionId: string) {
    if (account && isPlatformId(connectionId)) throw new Error('平台连接由管理员配置')
    await this.db.delete('connections', connectionId)
    const activeId = await this.db.get('settings', 'active-connection-id')
    if (activeId === connectionId) await this.db.delete('settings', 'active-connection-id')
    return this.settingsSnapshot()
  }

  private async resolveConnection(connectionId: unknown, targetModel = '') {
    const stored = await this.db.getAll('connections') as StoredConnection[]
    const savedAutoRoute = await this.db.get('settings', 'auto-route-groups')
    const autoRoute = savedAutoRoute === undefined ? true : Boolean(savedAutoRoute)
    const requestedId = String(connectionId || await this.db.get('settings', 'active-connection-id') || '')
    let connection = stored.find((item) => item.id === requestedId)
    if (!connection && isPlatformId(requestedId)) throw new Error('此供应商已停用或移除，请重新选择模型')
    const lowerTarget = targetModel.trim().toLocaleLowerCase()
    const hasModel = (c: StoredConnection) => {
      const list = [...(c.all_models || []), ...(c.models || []), ...(c.video_models || []), ...(c.chat_models || [])]
      return list.some((m) => m.toLocaleLowerCase() === lowerTarget)
    }
    if (autoRoute && lowerTarget && !(account && requestedId)) {
      const synced = Boolean(connection && ((connection.all_models && connection.all_models.length) || connection.models.length))
      if (!connection || (synced && !hasModel(connection))) {
        const matched = stored.find((c) => Boolean(c.key_cipher && c.key_iv) && hasModel(c))
        if (matched) connection = matched
      }
    }
    if (!connection) connection = stored.find((c) => Boolean(c.key_cipher && c.key_iv))
    if (!connection) throw new Error('请先配置一个有效连接')
    if (isPlatformId(connection.id)) {
      if (!account || account.id !== this.ownerId) throw new Error('登录账号已变更')
      return { connection, apiKey: '' }
    }
    const apiKey = await this.decryptKey(connection)
    if (!apiKey) throw new Error('当前连接没有可用的 API Key')
    return { connection, apiKey }
  }

  private async fetchModelsBundle(baseUrl: string, apiKey: string) {
    await this.catalogSnapshot(false)
    return fetchModelList(baseUrl, apiKey)
  }

  private async testConnection(payload: Record<string, any>) {
    const current = payload.connection_id ? await this.db.get('connections', String(payload.connection_id)) as StoredConnection | undefined : undefined
    const address = cleanBaseUrl(payload.base_url || current?.base_url)
    const key = String(payload.api_key || '').trim() || (current?.base_url === address ? await this.decryptKey(current) : '')
    if (!key) throw new Error('请填写 API Key')
    const bundle = await this.fetchModelsBundle(String(payload.base_url || current?.base_url || DEFAULT_BASE_URL), key)
    return {
      ok: true,
      models: bundle.image_models,
      video_models: bundle.video_models,
      chat_models: bundle.chat_models,
      all_models: bundle.all_models,
      detected_groups: bundle.detected_groups,
      model_count: bundle.image_models.length,
      total_model_count: bundle.all_models.length,
    }
  }

  private async loadPromptLibrary(force = false) {
    if (force) {
      this.promptLibrary = await fetchPromptRegistry(true)
      return this.promptLibrary
    }
    if (this.promptLibrary) return this.promptLibrary
    const response = await fetch(new URL('prompt-library.json', document.baseURI))
    if (!response.ok) throw new Error(`提示词快照加载失败：HTTP ${response.status}`)
    const data = await response.json()
    if (!Array.isArray(data.items) || !Array.isArray(data.sources)) throw new Error('提示词快照格式不正确')
    this.promptLibrary = data
    return data as PromptLibrary
  }

  private async librarySnapshot() {
    const library = await this.loadPromptLibrary()
    return {
      sources: library.sources,
      syncing: false,
      synced_at: library.synced_at,
      prompt_count: library.items.length,
      registry_revision: library.registry?.revision || '',
      registry_generated_at: library.registry?.generated_at || '',
    }
  }

  private async refreshLibrary() {
    await this.loadPromptLibrary(true)
    return { ok: true }
  }

  private async promptPage(params: URLSearchParams) {
    const library = await this.loadPromptLibrary()
    const offset = Math.max(0, Number(params.get('offset') || 0))
    const limit = Math.min(60, Math.max(1, Number(params.get('limit') || 24)))
    const keyword = String(params.get('keyword') || '').trim().toLocaleLowerCase()
    const source = String(params.get('source') || '')
    const category = String(params.get('category') || '')
    const sourceItems = library.items.filter((item) => !source || item.source_id === source)
    const categoryLabel = (item: Record<string, any>) => [item.category, item.sub_category]
      .map((value) => String(value || '').trim())
      .filter(Boolean)
      .join(' / ')
    const categories = [...new Set(sourceItems.map(categoryLabel).filter(Boolean))]
      .sort((left, right) => String(left).localeCompare(String(right), 'zh-CN'))
    const items = sourceItems.filter((item) => {
      const itemCategory = categoryLabel(item)
      if (category && itemCategory !== category) return false
      if (!keyword) return true
      return ['title', 'description', 'prompt', 'category', 'sub_category', 'author', 'source_name']
        .map((field) => String(item[field] || '')).join(' ').toLocaleLowerCase().includes(keyword)
    })
    return {
      items: items.slice(offset, offset + limit), total: items.length, offset, limit,
      has_more: offset + limit < items.length, categories,
    }
  }

  private async storageSnapshot() {
    const images = await this.db.getAll('images') as StoredImage[]
    const estimate: StorageEstimate = await navigator.storage?.estimate?.().catch(() => ({})) || {}
    const persisted = await navigator.storage?.persisted?.().catch(() => false) || false
    const videoCount = images.filter((i) => i.media_type === 'video').length
    return {
      output_dir: '此浏览器 / 小恐龙作品库',
      default_output_dir: '此浏览器 / 小恐龙作品库',
      source: 'browser',
      locked: true,
      image_count: images.length,
      photo_count: images.length - videoCount,
      video_count: videoCount,
      total_bytes: images.reduce((sum, image) => sum + Number(image.bytes || image.blob?.size || 0), 0),
      browser_persisted: persisted,
      quota_bytes: Number(estimate.quota || 0),
      usage_bytes: Number(estimate.usage || 0),
    }
  }

  private async storageAction(payload: Record<string, any>) {
    if (payload.action === 'persist') {
      const persisted = await navigator.storage?.persist?.().catch(() => false) || false
      return { ...(await this.storageSnapshot()), browser_persisted: persisted }
    }
    if (payload.action === 'clear') {
      const transaction = this.db.transaction(['jobs', 'images'], 'readwrite')
      await Promise.all([transaction.objectStore('jobs').clear(), transaction.objectStore('images').clear(), transaction.done])
      for (const url of this.objectUrls.values()) URL.revokeObjectURL(url)
      this.objectUrls.clear()
      return this.storageSnapshot()
    }
    throw new Error('浏览器作品库不使用本地目录')
  }

  private async imageUrl(imageId: string) {
    const existing = this.objectUrls.get(imageId)
    if (existing) return existing
    const image = await this.db.get('images', imageId) as StoredImage | undefined
    if (!image) return ''
    if (!image.blob || !image.blob.size) return image.remote_url || ''
    const url = URL.createObjectURL(image.blob)
    this.objectUrls.set(imageId, url)
    return url
  }

  private imagePublic(image: StoredImage, url: string) {
    const { blob: _blob, job_id: _jobId, ...publicImage } = image
    return { ...publicImage, media_type: image.media_type || 'image', relative_path: image.name, url }
  }

  private async galleryRecords(keyword = '', mediaType = 'all') {
    const value = keyword.trim().toLocaleLowerCase()
    const images = await this.db.getAll('images') as StoredImage[]
    return images.filter((image) => {
      const kind = image.media_type || 'image'
      if (mediaType === 'image' && kind !== 'image') return false
      if (mediaType === 'video' && kind !== 'video') return false
      return !value || `${image.name} ${image.prompt} ${image.model}`.toLocaleLowerCase().includes(value)
    })
  }

  private async galleryPage(params: URLSearchParams) {
    const offset = Math.max(0, Number(params.get('offset') || 0))
    const limit = Math.min(60, Math.max(1, Number(params.get('limit') || 24)))
    const sort = String(params.get('sort') || 'created_desc')
    const mediaType = String(params.get('media_type') || 'all')
    const records = await this.galleryRecords(String(params.get('keyword') || ''), mediaType)
    records.sort((left, right) => {
      let result = 0
      if (sort.startsWith('name_')) result = left.name.localeCompare(right.name, 'zh-CN')
      else if (sort.startsWith('size_')) result = left.bytes - right.bytes
      else result = left.created_at.localeCompare(right.created_at)
      return sort.endsWith('_desc') ? -result : result
    })
    const safeOffset = records.length && offset >= records.length ? Math.floor((records.length - 1) / limit) * limit : offset
    const pageRecords = records.slice(safeOffset, safeOffset + limit)
    const items = await Promise.all(pageRecords.map(async (image) => this.imagePublic(image, await this.imageUrl(image.id))))
    return {
      items, total: records.length, offset: safeOffset, limit,
      page: Math.floor(safeOffset / limit) + 1,
      page_count: Math.max(1, Math.ceil(records.length / limit)),
      has_previous: safeOffset > 0,
      has_more: safeOffset + items.length < records.length,
      sort,
      media_type: mediaType,
    }
  }

  private async selectedImages(payload: Record<string, any>) {
    const scope = String(payload.scope || 'ids')
    const mediaType = scope === 'query' ? String(payload.media_type || 'all') : 'all'
    const records = await this.galleryRecords(scope === 'query' ? String(payload.keyword || '') : '', mediaType)
    const ids = new Set(Array.isArray(payload.ids) ? payload.ids.map(String) : [])
    const excluded = new Set(Array.isArray(payload.exclude_ids) ? payload.exclude_ids.map(String) : [])
    const selected = scope === 'query' ? records.filter((image) => !excluded.has(image.id)) : records.filter((image) => ids.has(image.id))
    if (!selected.length) throw new Error('没有选中任何作品')
    if (selected.length > 1000) throw new Error('单次操作最多处理 1000 个作品')
    return selected
  }

  private async uploadGalleryImage(payload: Record<string, any>) {
    const dataUrl = String(payload.data_url || '').trim()
    if (!dataUrl.startsWith('data:image/')) throw new Error('仅支持上传 PNG、JPEG 或 WebP 图片')
    const resp = await fetch(dataUrl)
    const blob = await resp.blob()
    const id = randomId()
    const ext = blob.type === 'image/webp' ? '.webp' : blob.type === 'image/jpeg' ? '.jpg' : '.png'
    const rawName = String(payload.name || 'reference').replace(/\.[^.]+$/, '').slice(0, 40) || 'reference'
    const name = `${rawName}-${id.slice(0, 6)}${ext}`
    const createdAt = nowIso()
    const record: StoredImage = {
      id,
      media_type: 'image',
      name,
      bytes: blob.size,
      created_at: createdAt,
      blob,
      prompt: '',
      model: '',
      protocol: '',
      mode: 'upload',
      job_id: '',
    }
    await this.db.put('images', record)
    let url = this.objectUrls.get(id)
    if (!url) {
      url = URL.createObjectURL(blob)
      this.objectUrls.set(id, url)
    }
    return { id, media_type: 'image', name, bytes: blob.size, created_at: createdAt, url }
  }

  private async galleryAction(payload: Record<string, any>) {
    if (payload.action !== 'delete') throw new Error('不支持的作品库操作')
    const images = await this.selectedImages(payload)
    const transaction = this.db.transaction('images', 'readwrite')
    for (const image of images) transaction.store.delete(image.id)
    await transaction.done
    for (const image of images) {
      const url = this.objectUrls.get(image.id)
      if (url) URL.revokeObjectURL(url)
      this.objectUrls.delete(image.id)
    }
    return { action: 'delete', affected: images.length, failed: 0, failures: [] }
  }

  private async failInterruptedJobs() {
    const jobs = await this.db.getAll('jobs') as Array<Record<string, any>>
    const interrupted = jobs.filter((job) => ['queued', 'running'].includes(job.status))
    if (interrupted.length) {
      const transaction = this.db.transaction('jobs', 'readwrite')
      for (const job of interrupted) {
        const completedAt = nowIso()
        transaction.store.put({
          ...job,
          status: 'failed',
          updated_at: completedAt,
          completed_at: completedAt,
          error: '页面在任务完成前关闭，浏览器无法继续后台生成。',
        })
      }
      await transaction.done
    }

    const sessions = await this.db.getAll('agent_sessions') as Array<Record<string, any>>
    const staleSessions = sessions.filter((s) => (
      ['running', 'awaiting_approval'].includes(String(s.status || ''))
      || (Array.isArray(s.messages) && s.messages.some((m: any) => m?.status === 'streaming'))
    ))
    if (staleSessions.length) {
      const sessTx = this.db.transaction('agent_sessions', 'readwrite')
      for (const s of staleSessions) {
        s.status = 'idle'
        s.updated_at = nowIso()
        for (const m of Array.isArray(s.messages) ? s.messages : []) {
          if (m?.status === 'streaming') {
            m.status = 'done'
            m.thinking_done = true
            if (!m.content && !(m.jobs?.length)) {
              m.content = '上次对话因页面刷新已中断，可重新发送或继续提问。'
            }
          }
          for (const tc of Array.isArray(m?.tool_calls) ? m.tool_calls : []) {
            if (tc?.status === 'running' || tc?.status === 'awaiting_approval') {
              tc.status = 'error'
              tc.output = tc.output || { error: '页面刷新中断了本次工具调用' }
            }
          }
        }
        sessTx.store.put(s)
      }
      await sessTx.done
    }
  }

  private async hydrateJob(job: Record<string, any>) {
    const result = job.result ? { ...job.result } : job.result
    if (result?.images) {
      result.images = await Promise.all(result.images.map(async (image: Record<string, any>) => ({
        ...image,
        url: image.id ? await this.imageUrl(image.id) : '',
      })))
    }
    if (result?.videos) {
      result.videos = await Promise.all(result.videos.map(async (video: Record<string, any>) => ({
        ...video,
        url: video.id ? await this.imageUrl(video.id) : '',
      })))
    }
    return { ...job, result }
  }

  private summary(job: Record<string, any>) {
    const result = job.result || {}
    const mediaType = job.media_type || result.media_type || (result.videos?.length ? 'video' : 'image')
    const image = result.images?.[0]
    const video = result.videos?.[0]
    return {
      id: job.id,
      media_type: mediaType,
      name: job.name,
      status: job.status,
      created_at: job.created_at,
      updated_at: job.updated_at || job.completed_at || job.created_at,
      completed_at: job.completed_at || '',
      model: job.model,
      prompt: String(job.prompt || '').slice(0, 140),
      connection_id: job.connection_id,
      connection_name: job.connection_name,
      count: result.requested || job.count,
      concurrency: job.concurrency,
      succeeded: result.succeeded || 0,
      failed: result.failed || 0,
      duration_seconds: result.duration_seconds || 0,
      thumbnail_url: image?.url || '',
      video_url: video?.url || '',
      error: String(job.error || '').slice(0, 240),
    }
  }

  private async jobHistory(params: URLSearchParams) {
    const limit = Math.min(100, Math.max(1, Number(params.get('limit') || 50)))
    const mediaType = String(params.get('media_type') || 'all')
    let jobs = await this.db.getAll('jobs') as Array<Record<string, any>>
    if (mediaType === 'image' || mediaType === 'video') {
      jobs = jobs.filter((j) => (j.media_type || 'image') === mediaType)
    }
    jobs.sort((left, right) => String(right.updated_at || right.created_at).localeCompare(String(left.updated_at || left.created_at)))
    const hydrated = await Promise.all(jobs.slice(0, limit).map((job) => this.hydrateJob(job)))
    return { items: hydrated.map((job) => this.summary(job)), total: jobs.length }
  }

  private async getJob(jobId: string) {
    const job = await this.db.get('jobs', jobId) as Record<string, any> | undefined
    if (!job) throw new Error('任务不存在')
    return this.hydrateJob(job)
  }

  private async deleteJobHistory(jobId: string) {
    const job = await this.db.get('jobs', jobId) as Record<string, any> | undefined
    if (!job) throw new Error('任务不存在')
    if (this.activeJobs.has(jobId) || ['queued', 'running'].includes(String(job.status))) {
      throw new Error('生成中的任务不能删除')
    }
    await this.db.delete('jobs', jobId)
    return { id: jobId, deleted: true, images_preserved: true }
  }

  private async createJob(payload: Record<string, any>): Promise<Record<string, any>> {
    const requestedKind = String(payload.media_type || '').toLowerCase()
    const model = String(payload.model || (requestedKind === 'video' ? 'seedance2.5' : DEFAULT_MODEL)).trim()
    const explicitPlatformImage = requestedKind === 'image' && isPlatformId(payload.connection_id)
    const isVideo = requestedKind === 'video' || (!explicitPlatformImage && classifyModelKind(model) === 'video')
    if (isVideo) return this.createVideoJob(payload, model)

    const prompt = String(payload.prompt || '').trim()
    if (!prompt || prompt.length > 100_000) throw new Error('提示词不能为空且不能超过 100,000 个字符')
    const count = Number(payload.count || 1)
    const concurrency = Number(payload.concurrency || 1)
    if (!Number.isInteger(count) || count < 1 || count > 100 || !Number.isInteger(concurrency) || concurrency < 1 || concurrency > count) {
      throw new Error('生成数量必须为 1-100，并发数必须在 1 和生成数量之间')
    }
    const { connection } = await this.resolveConnection(payload.connection_id, model)
    const m2a = payload.protocol === 'm2a' || Boolean(connection.m2a_protocol)
    const platformImage = isPlatformId(connection.id) && connection.models.includes(model)
    const modelProtocol = m2a ? 'm2a' : imageModelProtocol(model) ?? (platformImage ? 'openai' : null)
    if (!modelProtocol) throw new Error(`${model} 不是可识别的图片模型`)
    const quality = String(payload.quality || '')
    const supportedQualities = modelQualityOptions(model)
    if (quality && supportedQualities.length && !supportedQualities.includes(quality as any)) throw new Error(`${model} 不支持 quality=${quality}`)
    const requestedSize = String(payload.size || '')
    const size = isExactImageModel(model) || modelProtocol === 'gemini'
      ? requestedSize
      : isNanoBananaModel(model)
        ? normalizeNanoBananaSize(requestedSize)
        : constrainImageSizeValue(requestedSize)
    const geminiImageConfig = modelProtocol === 'gemini' || modelProtocol === 'm2a'
      ? normalizeGeminiImageConfig(payload, size)
      : { aspect_ratio: '', image_size: '' }
    const inputImages = normalizeInputImages(payload)
    const inputImageBlobs = await Promise.all(inputImages.map(inputImageBlob))
    const normalizedPayload: Record<string, any> = {
      ...payload,
      protocol: modelProtocol,
      size: modelProtocol === 'gemini' ? '' : size,
      ...geminiImageConfig,
      input_images: inputImages,
      input_image_blobs: inputImageBlobs,
    }
    delete normalizedPayload.input_image
    const continueJobId = String(payload.continue_job_id || '').trim()
    const previousJob = continueJobId ? await this.db.get('jobs', continueJobId) as Record<string, any> | undefined : undefined
    const { result: previousResult, batches: previousBatches } = continuationState(previousJob)
    const createdAt = nowIso()
    const batch = {
      id: randomId().slice(0, 16),
      status: 'queued',
      created_at: createdAt,
      completed_at: '',
      prompt,
      model,
      size: normalizedPayload.size,
      ...geminiImageConfig,
      mode: inputImages.length ? 'image-to-image' : 'text-to-image',
      protocol: modelProtocol,
      connection_id: connection.id,
      connection_name: connection.name,
      count,
      concurrency,
    }
    const job = {
      id: continueJobId || randomId().slice(0, 16),
      media_type: 'image',
      batch_id: batch.id,
      name: previousJob
        ? deriveSmartJobTitle(prompt, previousJob.name, 'image')
        : deriveSmartJobTitle(prompt, payload.filename, 'image'),
      status: 'queued',
      created_at: previousJob?.created_at || createdAt,
      updated_at: createdAt,
      completed_at: '',
      prompt,
      model,
      connection_id: connection.id,
      connection_name: connection.name,
      protocol: modelProtocol,
      mode: batch.mode,
      size: normalizedPayload.size,
      ...geminiImageConfig,
      count,
      concurrency,
      progress: [],
      result: mergeGenerationBatch(previousResult, previousBatches, batch, {}, 'queued'),
      error: '',
    }
    await this.db.put('jobs', job)
    this.activeJobs.add(job.id)
    void this.runJob(job.id, normalizedPayload, previousResult, previousBatches, batch).finally(() => this.activeJobs.delete(job.id))
    return job
  }

  private async createVideoJob(payload: Record<string, any>, model: string) {
    const prompt = String(payload.prompt || '').trim()
    const lastFrame = String(payload.last_frame || '').trim()
    const refs: string[] = Array.isArray(payload.reference_images) ? payload.reference_images.map(String).filter(Boolean) : []
    if (Array.isArray(payload.reference_asset_ids)) {
      for (const id of payload.reference_asset_ids) {
        const asset = await this.db.get('images', String(id)) as StoredImage | undefined
        if (asset?.remote_url) refs.push(asset.remote_url)
      }
    }
    const isGrokSingleFirst = model.toLowerCase() === 'grok-imagine-video-1.5' && refs.length === 1 && !lastFrame
    if (!prompt && !isGrokSingleFirst) throw new Error('请输入视频提示词')
    const { connection, apiKey } = await this.resolveConnection(payload.connection_id, model)
    const seconds = Math.max(1, Math.min(30, Number(payload.seconds || 5)))
    const resolution = String(payload.resolution || '720p').toLowerCase()
    const aspectRatio = String(payload.aspect_ratio || '16:9')
    const taskMode = String(payload.task_mode || 'generate')
    const h3Style = Number(payload.style || 0)
    const createdAt = nowIso()
    const job: Record<string, any> = {
      id: randomId().slice(0, 16),
      media_type: 'video',
      name: deriveSmartJobTitle(prompt, payload.filename, 'video'),
      status: 'queued',
      created_at: createdAt,
      updated_at: createdAt,
      completed_at: '',
      prompt,
      model,
      connection_id: connection.id,
      connection_name: connection.name,
      protocol: 'openai-video',
      mode: refs.length ? 'image-to-video' : 'text-to-video',
      aspect_ratio: aspectRatio,
      resolution,
      seconds,
      ...(h3Style >= 1 && h3Style <= 4 ? { style: h3Style } : {}),
      count: 1,
      concurrency: 1,
      progress: [],
      result: { media_type: 'video', model, requested: 1, succeeded: 0, failed: 0, videos: [], images: [], failures: [] },
      error: '',
    }
    await this.db.put('jobs', job)
    this.activeJobs.add(job.id)
    void this.runVideoJob(job.id, connection, apiKey, refs, taskMode, lastFrame).finally(() => this.activeJobs.delete(job.id))
    return job
  }

  private async runVideoJob(jobId: string, connection: StoredConnection, apiKey: string, refs: string[], taskMode: string, lastFrame = '') {
    const started = performance.now()
    const job = await this.db.get('jobs', jobId) as Record<string, any>
    job.status = 'running'
    job.started_at = nowIso()
    await this.db.put('jobs', job)
    try {
      const lowerModel = String(job.model || '').toLowerCase()
      const supportsLastFrame = ['seedance2.0', 'seedance2.5-flash-fixed', 'grok-imagine-video-1.5'].includes(lowerModel)
      const safeLastFrame = supportsLastFrame ? lastFrame : ''
      const effectiveRes = (lowerModel === 'grok-imagine-video-1.5' && job.resolution === '1080p' && (safeLastFrame || refs.length > 1))
        ? '720p'
        : job.resolution
      const submitRes = await connectionFetch(apiUrl(connection.base_url, '/v1/videos'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: job.model,
          ...(job.prompt ? { prompt: job.prompt } : {}),
          seconds: job.seconds,
          resolution: effectiveRes,
          aspect_ratio: job.aspect_ratio,
          ...(lowerModel === 'minimax-h3' && Number(job.style) >= 1 && Number(job.style) <= 4 ? { style: Number(job.style) } : {}),
          ...(lowerModel.startsWith('seedance') && taskMode !== 'generate' ? { task_mode: taskMode } : {}),
          ...(safeLastFrame
            ? {
                last_frame: safeLastFrame,
                ...(refs.length === 1 ? { input_reference: refs[0] } : refs.length ? { reference_images: refs } : {}),
              }
            : (lowerModel === 'grok-imagine-video-1.5' && refs.length === 1
                ? { input_reference: refs[0] }
                : (refs.length ? { reference_images: refs } : {}))),
        }),
        credentials: 'omit',
      })
      if (!submitRes.ok) throw await responseError(submitRes)
      let state = await submitRes.json()
      const taskId = String(state?.id || state?.task_id || state?.data?.id || '')
      if (!taskId) throw new Error('视频接口未返回任务 ID')
      job.remote_task_id = taskId
      job.progress = [`[submitted] task_id=${taskId}`]
      await this.db.put('jobs', job)

      let pollErrors = 0
      for (let step = 0; step < 220; step += 1) {
        const st = String(state?.status || state?.state || '').toLowerCase()
        if (['completed', 'succeeded', 'success', 'done', 'finished'].includes(st)) break
        if (['failed', 'error', 'cancelled', 'canceled'].includes(st)) {
          throw new Error(String(state?.error?.message || state?.error || state?.fail_reason || `视频生成失败 (${st})`))
        }
        await new Promise((r) => window.setTimeout(r, 4000))
        try {
          const pollRes = await connectionFetch(apiUrl(connection.base_url, `/v1/videos/${encodeURIComponent(taskId)}`), {
            headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
            credentials: 'omit',
          })
          if (!pollRes.ok) {
            if (pollRes.status === 429 || pollRes.status >= 500) {
              pollErrors += 1
              if (pollErrors < 10) continue
            }
            throw await responseError(pollRes)
          }
          state = await pollRes.json()
          pollErrors = 0
        } catch (pollErr: any) {
          if (pollErr instanceof TypeError || String(pollErr?.message || '').includes('fetch')) {
            pollErrors += 1
            if (pollErrors < 10) continue
          }
          throw pollErr
        }
        const cur = await this.db.get('jobs', jobId) as Record<string, any>
        const pct = typeof state?.progress === 'number' ? ` progress=${state.progress}%` : ''
        cur.progress = [...(cur.progress || []).slice(-40), `[polling] task_id=${taskId} status=${state?.status || 'running'}${pct}`]
        cur.updated_at = nowIso()
        await this.db.put('jobs', cur)
      }

      const directUrl = httpUrl(state?.video_url || state?.url || state?.output?.video_url || state?.data?.[0]?.url)
      const contentEndpoint = apiUrl(connection.base_url, `/v1/videos/${encodeURIComponent(taskId)}/content`)
      let baseHost = ''
      let directHost = ''
      try { baseHost = new URL(connection.base_url).host.toLowerCase() } catch {}
      try { if (directUrl) directHost = new URL(directUrl).host.toLowerCase() } catch {}
      const directNeedsAuth = Boolean(apiKey && directUrl && baseHost && directHost === baseHost)
      let dlRes: Response
      try {
        dlRes = await connectionFetch(directUrl || contentEndpoint, {
          headers: (!directUrl || directNeedsAuth) ? { Authorization: `Bearer ${apiKey}` } : {}, credentials: 'omit',
        })
      } catch (error) {
        if (!directUrl || directUrl === contentEndpoint) throw error
        dlRes = await connectionFetch(contentEndpoint, { headers: { Authorization: `Bearer ${apiKey}` }, credentials: 'omit' })
      }
      if (!dlRes.ok && directUrl && directUrl !== contentEndpoint) {
        dlRes = await connectionFetch(contentEndpoint, { headers: { Authorization: `Bearer ${apiKey}` }, credentials: 'omit' })
      }
      if (!dlRes.ok) throw await responseError(dlRes)
      const blob = await dlRes.blob()
      const duration = Math.round((performance.now() - started) / 100) / 10
      const videoId = randomId()
      const name = `${job.name || 'video'}-${jobId.slice(0, 6)}.mp4`
      const stored: StoredImage = {
        id: videoId,
        media_type: 'video',
        name,
        bytes: blob.size,
        created_at: nowIso(),
        blob,
        prompt: job.prompt,
        model: job.model,
        protocol: 'openai-video',
        mode: job.mode,
        remote_url: directUrl,
        resolution: job.resolution,
        aspect_ratio: job.aspect_ratio,
        seconds: job.seconds,
        connection_id: connection.id,
        connection_name: connection.name,
        duration_seconds: duration,
        job_id: jobId,
      }
      await this.db.put('images', stored)
      const done = await this.db.get('jobs', jobId) as Record<string, any>
      done.status = 'completed'
      done.completed_at = nowIso()
      done.updated_at = done.completed_at
      done.result = {
        media_type: 'video',
        model: job.model,
        requested: 1,
        succeeded: 1,
        failed: 0,
        duration_seconds: duration,
        videos: [{ index: 1, id: videoId, bytes: blob.size, seconds: job.seconds, resolution: job.resolution, duration_seconds: duration, remote_url: directUrl }],
        images: [],
        failures: [],
      }
      await this.db.put('jobs', done)
    } catch (error: any) {
      const failedJob = await this.db.get('jobs', jobId) as Record<string, any>
      failedJob.status = 'failed'
      failedJob.completed_at = nowIso()
      failedJob.updated_at = failedJob.completed_at
      failedJob.error = String(error?.message || error).slice(0, 800)
      failedJob.result = { ...failedJob.result, failed: 1, failures: [{ error: failedJob.error }] }
      await this.db.put('jobs', failedJob)
    }
  }

  private async runJob(
    jobId: string,
    payload: Record<string, any>,
    previousResult: Record<string, any>,
    previousBatches: Array<Record<string, any>>,
    batch: Record<string, any>,
  ) {
    const started = performance.now()
    const job = await this.db.get('jobs', jobId) as Record<string, any>
    job.status = 'running'
    job.started_at = nowIso()
    job.updated_at = job.started_at
    if (job.result?.batches?.length) job.result.batches[job.result.batches.length - 1].status = 'running'
    if (job.result?.current_batch) job.result.current_batch.status = 'running'
    await this.db.put('jobs', job)
    const images: Array<Record<string, any>> = []
    const failures: Array<Record<string, any>> = []
    const total = Number(job.count)
    let cursor = 0

    const worker = async () => {
      while (cursor < total) {
        const index = ++cursor
        const requestStarted = performance.now()
        try {
          const generated = await this.generateWithRetry(job, payload, index)
          const dimensions = await imageDimensions(generated.blob)
          const extension = generated.blob.type.includes('gif')
            ? 'gif'
            : generated.blob.type.includes('svg')
              ? 'svg'
              : generated.blob.type.includes('jpeg')
                ? 'jpg'
                : generated.blob.type.includes('webp')
                  ? 'webp'
                  : 'png'
          const stem = String(payload.filename || 'generated').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 60) || 'generated'
          const uniqueStem = `${stem}-${String(batch.id).slice(0, 8)}`
          const name = total === 1 ? `${uniqueStem}.${extension}` : `${uniqueStem}-${String(index).padStart(3, '0')}.${extension}`
          const imageId = randomId()
          const duration = Math.round((performance.now() - requestStarted) / 100) / 10
          const stored: StoredImage = {
            id: imageId,
            media_type: 'image',
            name,
            bytes: generated.blob.size,
            created_at: nowIso(),
            blob: generated.blob,
            prompt: job.prompt,
            model: job.model,
            protocol: generated.protocol,
            mode: payload.input_images?.length ? 'image-to-image' : 'text-to-image',
            remote_url: generated.remoteUrl || '',
            connection_id: batch.connection_id,
            connection_name: batch.connection_name,
            ...dimensions,
            duration_seconds: duration,
            job_id: jobId,
            batch_id: batch.id,
            size: batch.size,
          }
          await this.db.put('images', stored)
          images.push({
            index, status: 'success', duration_seconds: duration, attempts: generated.attempts,
            bytes: stored.bytes, width: stored.width, height: stored.height,
            remote_url: generated.remoteUrl || '',
            output: name, id: imageId, created_at: stored.created_at,
          })
        } catch (error: any) {
          failures.push({
            index, status: 'failed', duration_seconds: Math.round((performance.now() - requestStarted) / 100) / 10,
            error: String(error?.message || error).slice(0, 1000), attempts: Number(error?.attempts || 1),
          })
        }
        const current = await this.db.get('jobs', jobId) as Record<string, any>
        const runningBatch = { ...batch, status: 'running' }
        current.result = mergeGenerationBatch(previousResult, previousBatches, runningBatch, this.batchResult(job, images, failures, started), 'running')
        current.updated_at = nowIso()
        await this.db.put('jobs', current)
      }
    }

    try {
      await Promise.all(Array.from({ length: Math.min(job.concurrency, total) }, () => worker()))
      const current = await this.db.get('jobs', jobId) as Record<string, any>
      const status = failures.length ? 'failed' : 'completed'
      const completedAt = nowIso()
      const completedBatch = { ...batch, status, completed_at: completedAt }
      current.status = status
      current.updated_at = completedAt
      current.completed_at = completedAt
      current.error = failures.map((failure) => failure.error).join('; ').slice(0, 1000)
      current.result = mergeGenerationBatch(previousResult, previousBatches, completedBatch, this.batchResult(job, images, failures, started), status)
      await this.db.put('jobs', current)
    } catch (error: any) {
      const current = await this.db.get('jobs', jobId) as Record<string, any>
      const completedAt = nowIso()
      const completedBatch = { ...batch, status: 'failed', completed_at: completedAt }
      current.status = 'failed'
      current.updated_at = completedAt
      current.completed_at = completedAt
      current.error = String(error?.message || error).slice(0, 1000)
      const failed = [...failures, { error: current.error }]
      current.result = mergeGenerationBatch(previousResult, previousBatches, completedBatch, this.batchResult(job, images, failed, started), 'failed')
      await this.db.put('jobs', current)
    }
  }

  private batchResult(job: Record<string, any>, images: Array<Record<string, any>>, failures: Array<Record<string, any>>, started: number) {
    return {
      media_type: 'image',
      protocol: job.protocol || imageModelProtocol(job.model) || '',
      mode: job.mode,
      model: job.model,
      requested: job.count,
      concurrency: job.concurrency,
      succeeded: images.length,
      failed: failures.length,
      duration_seconds: Math.round((performance.now() - started) / 100) / 10,
      images: [...images].sort((left, right) => left.index - right.index),
      failures: [...failures].sort((left, right) => left.index - right.index),
    }
  }

  private async generateWithRetry(job: Record<string, any>, payload: Record<string, any>, index: number) {
    const maxRetries = isPlatformId(job.connection_id) ? 0 : Math.max(0, Math.min(3, Number(payload.retries ?? 0)))
    let lastErr: any = null
    for (let attempt = 1; attempt <= maxRetries + 1; attempt += 1) {
      try {
        const generated = await this.generateOne(job, payload)
        return { ...generated, attempts: attempt, index }
      } catch (err: any) {
        lastErr = err
        err.attempts = attempt
        if (!err?.transient || attempt > maxRetries) throw err
        await new Promise((r) => window.setTimeout(r, 2500 * attempt))
      }
    }
    throw lastErr
  }

  private async generateOne(job: Record<string, any>, payload: Record<string, any>): Promise<{ blob: Blob; protocol: string; remoteUrl?: string }> {
    const { connection, apiKey } = await this.resolveConnection(job.connection_id, job.model)
    const protocol = String(payload.protocol || (connection.m2a_protocol ? 'm2a' : imageModelProtocol(job.model) || 'openai'))
    const delivery = String(payload.delivery || 'auto').toLowerCase()
    const outputFormat = String(payload.output_format || 'auto').toLowerCase()
    const timeoutMs = Math.max(120_000, Math.min(1_800_000, Number(payload.timeout || 600) * 1000))
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), timeoutMs)
    try {
      const inputImages = Array.isArray(payload.input_images) ? payload.input_images as string[] : []
      const inputImageBlobs = Array.isArray(payload.input_image_blobs) ? payload.input_image_blobs as Blob[] : []
      if (protocol === 'gemini') {
        const parts: Array<Record<string, any>> = [{ text: job.prompt }]
        for (const inputImage of inputImages) {
          const [header, data] = inputImage.split(',', 2)
          parts.push({ inlineData: { mimeType: header.match(/^data:([^;]+)/)?.[1] || 'image/png', data } })
        }
        const imageSettings = normalizeGeminiImageConfig(job, String(job.size || ''))
        const imageConfig: Record<string, string> = {}
        if (imageSettings.aspect_ratio) imageConfig.aspectRatio = imageSettings.aspect_ratio
        if (imageSettings.image_size) imageConfig.imageSize = imageSettings.image_size
        const generationConfig: Record<string, any> = {}
        if (delivery === 'url') generationConfig.responseModalities = ['TEXT']
        else if (delivery === 'b64') generationConfig.responseModalities = ['IMAGE']
        else if (isPlatformId(connection.id)) generationConfig.responseModalities = ['TEXT', 'IMAGE']
        if (Object.keys(imageConfig).length) generationConfig.imageConfig = imageConfig
        const headers: Record<string, string> = { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' }
        if (!connection.base_url.toLowerCase().includes('googleapis.com')) headers.Authorization = `Bearer ${apiKey}`
        const response = await connectionFetch(apiUrl(connection.base_url, `/v1beta/models/${encodeURIComponent(job.model)}:generateContent`), {
          method: 'POST',
          headers,
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            ...(Object.keys(generationConfig).length ? { generationConfig } : {}),
            ...(outputFormat !== 'auto' ? { output_format: outputFormat } : {}),
          }),
          credentials: 'omit',
          signal: controller.signal,
        })
        if (!response.ok) throw await this.generationError(response)
        const data = await response.json()
        const image = geminiImageReference(data)
        if (image?.kind === 'inline') return { blob: blobFromBase64(image.data, image.mimeType), protocol: 'gemini' }
        if (image?.kind === 'url') {
          try {
            const imageResponse = await fetch(image.url, { credentials: 'omit', signal: controller.signal })
            if (!imageResponse.ok) throw await this.generationError(imageResponse)
            return { blob: await imageResponse.blob(), protocol: 'gemini', remoteUrl: image.url }
          } catch (dlErr: any) {
            if (dlErr instanceof TypeError && !controller.signal.aborted) {
              return { blob: new Blob([]), protocol: 'gemini', remoteUrl: image.url }
            }
            throw dlErr
          }
        }
        throw new Error('Gemini 响应中没有可用的图片数据或链接')
      }

      let response: Response
      if (protocol === 'm2a') {
        response = await connectionFetch(apiUrl(connection.base_url, '/v1/images/generations'), {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'X-Media2API-Protocol': 'MEDIA2API', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: job.model,
            prompt: job.prompt,
            n: 1,
            ...(job.size ? { size: job.size } : {}),
            ...(job.aspect_ratio ? { aspect_ratio: job.aspect_ratio } : {}),
            ...(job.image_size ? { image_size: job.image_size } : {}),
            ...(payload.quality ? { quality: payload.quality } : {}),
            ...(outputFormat !== 'auto' ? { output_format: outputFormat } : {}),
            ...(delivery === 'url' ? { response_format: 'url' } : delivery === 'b64' ? { response_format: 'b64_json' } : {}),
            ...(inputImages.length ? { reference_images: inputImages } : {}),
          }),
          credentials: 'omit',
          signal: controller.signal,
        })
      } else if (inputImageBlobs.length) {
        const body = new FormData()
        body.set('model', job.model)
        body.set('prompt', job.prompt)
        body.set('n', '1')
        if (job.size) {
          body.set('size', job.size)
        } else {
          if (job.aspect_ratio) body.set('aspect_ratio', String(job.aspect_ratio))
          if (job.image_size) body.set('image_size', String(job.image_size))
        }
        if (payload.quality && payload.quality !== 'auto') body.set('quality', String(payload.quality))
        if (delivery === 'url') body.set('response_format', 'url')
        else if (delivery === 'b64') body.set('response_format', 'b64_json')
        if (outputFormat !== 'auto') {
          body.set('output_format', outputFormat)
          if (outputFormat === 'gif') {
            if (payload.frame_count) body.set('frame_count', String(payload.frame_count))
            if (payload.frame_duration_ms) body.set('frame_duration_ms', String(payload.frame_duration_ms))
            if (payload.gif_only !== false) body.set('gif_only', 'true')
          }
        }
        inputImageBlobs.forEach((image, index) => {
          const extension = image.type.includes('webp') ? 'webp' : image.type.includes('png') ? 'png' : 'jpg'
          body.append('image', image, `reference-${index + 1}.${extension}`)
        })
        if (payload.mask_image && !['gif', 'svg'].includes(outputFormat)) {
          const maskBlob = await inputImageBlob(String(payload.mask_image), 0)
          body.append('mask', maskBlob, 'mask.png')
        }
        response = await connectionFetch(apiUrl(connection.base_url, '/v1/images/edits'), {
          method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body, credentials: 'omit', signal: controller.signal,
        })
      } else {
        response = await connectionFetch(apiUrl(connection.base_url, '/v1/images/generations'), {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: job.model,
            prompt: job.prompt,
            n: 1,
            ...(job.size ? { size: job.size } : {}),
            ...(payload.quality && payload.quality !== 'auto' ? { quality: payload.quality } : {}),
            ...(outputFormat !== 'auto' ? { output_format: outputFormat } : {}),
            ...(outputFormat === 'gif' ? {
              ...(payload.frame_count ? { frame_count: Number(payload.frame_count) } : {}),
              ...(payload.frame_duration_ms ? { frame_duration_ms: Number(payload.frame_duration_ms) } : {}),
              ...(payload.gif_only !== false ? { gif_only: true } : {}),
            } : {}),
            ...(delivery === 'url' ? { response_format: 'url' } : delivery === 'b64' ? { response_format: 'b64_json' } : {}),
          }),
          credentials: 'omit',
          signal: controller.signal,
        })
      }
      if (!response.ok) throw await this.generationError(response)
      const data = await response.json()
      const items = Array.isArray(data?.data) ? data.data : []
      const item = items[0]
      if (!item || typeof item !== 'object') throw new Error('接口响应中没有 data[0] 图片对象')
      if (typeof item.b64_json === 'string' && item.b64_json) {
        return { blob: blobFromBase64(item.b64_json), protocol, remoteUrl: httpUrl(item.url) }
      }
      const imageUrl = httpUrl(item.url)
      if (imageUrl) {
        try {
          const imageResponse = await fetch(imageUrl, { credentials: 'omit', signal: controller.signal })
          if (!imageResponse.ok) throw await this.generationError(imageResponse)
          return { blob: await imageResponse.blob(), protocol, remoteUrl: imageUrl }
        } catch (dlErr: any) {
          if (dlErr instanceof TypeError && !controller.signal.aborted) {
            return { blob: new Blob([]), protocol, remoteUrl: imageUrl }
          }
          throw dlErr
        }
      }
      throw new Error('接口响应中没有可用的 Base64 图片或 HTTP(S) 图片地址')
    } catch (error: any) {
      if (error?.name === 'AbortError' || error instanceof TypeError) error.transient = true
      throw error
    } finally {
      window.clearTimeout(timeout)
    }
  }

  private browserSetupPrompts(): Record<string, string> {
    const baseCmd = (
      '请帮我在本机启动「小恐龙工作台 (Klong Studio)」桌面联动版，并自动挂载生图与视频 Skill：\n'
      + '1. 若本机尚未拉取仓库，请克隆 `https://github.com/yukkcat/klong-studio.git`，并将 `skills/klong-image` 软链接到全局技能目录（`~/.codex/skills/klong-image`、`~/.claude/skills/klong-image`、`~/.gemini/antigravity/skills/klong-image`）。\n'
      + '2. 在后台启动本地桥接服务：`python3 skills/klong-image/scripts/prompt_studio.py`（默认监听 `http://127.0.0.1:8765`），即可在工作台内直接切换调用本机 Codex / Claude Code / Antigravity。'
    )
    return {
      all: baseCmd,
      agy: baseCmd,
      codex: baseCmd,
      claude: baseCmd,
    }
  }

  private browserAgentRuntimes() {
    const prompts = this.browserSetupPrompts()
    const cloudNote = '云端多用户版出于安全隔离无法跨网调用你电脑上的本地命令行程序；在自己电脑启动本地版即可直接联动。'
    return [
      {
        id: 'api',
        name: '小恐龙 Agent',
        badge: '云端内置',
        available: true,
        description: '直连对话模型，支持深度思考、网页读取、词库检索与生图/视频工具调度',
        ai_setup_prompt: prompts.all,
      },
      {
        id: 'agy',
        name: 'Antigravity',
        badge: '本地版专属',
        available: false,
        description: '在个人电脑启动本地版后可直连本机 Antigravity CLI',
        desktop_note: cloudNote,
        ai_setup_prompt: prompts.agy,
      },
      {
        id: 'codex',
        name: 'Codex',
        badge: '本地版专属',
        available: false,
        description: '在个人电脑启动本地版后可直连本机 Codex CLI 与 CC Switch',
        desktop_note: cloudNote,
        ai_setup_prompt: prompts.codex,
      },
      {
        id: 'claude',
        name: 'Claude Code',
        badge: '本地版专属',
        available: false,
        description: '在个人电脑启动本地版后可直连本机 Claude Code / Claude Desktop',
        desktop_note: cloudNote,
        ai_setup_prompt: prompts.claude,
      },
    ]
  }

  private async agentSessions() {
    const sessions = await this.db.getAll('agent_sessions') as Array<Record<string, any>>
    sessions.sort((a, b) => String(b.updated_at || b.created_at).localeCompare(String(a.updated_at || a.created_at)))
    return {
      sessions: sessions.map((s) => ({
        id: s.id,
        title: s.title || '新对话',
        engine: 'api',
        model: s.model || '',
        status: s.status || 'idle',
        created_at: s.created_at || '',
        updated_at: s.updated_at || '',
        message_count: (s.messages || []).length,
      })),
      runtimes: this.browserAgentRuntimes(),
      setup_prompts: this.browserSetupPrompts(),
    }
  }

  private async getAgentSession(sessionId: string) {
    const session = await this.db.get('agent_sessions', sessionId)
    if (!session) throw new Error('对话不存在')
    return session
  }

  private resolveBrowserImageJobArgs(rawArgs: Record<string, any>, preferredImg: string, preferredConn = '') {
    const ratioRaw = String(rawArgs.aspect_ratio || '1:1').trim()
    const validRatio = IMAGE_RATIOS.includes(ratioRaw as ImageRatio) && ratioRaw !== 'auto' ? (ratioRaw as ImageRatio) : '1:1'
    const resRaw = String(rawArgs.resolution || '1K').trim().toUpperCase()
    const validRes = (['1K', '2K', '4K'].includes(resRaw) ? resRaw : '1K') as ImageResolution
    const preset = imageSizeFor(validRatio, validRes)
    const outFmtRaw = String(rawArgs.output_format || 'auto').trim().toLowerCase()
    const outFmt = ['auto', 'png', 'jpeg', 'webp', 'gif', 'svg'].includes(outFmtRaw) ? outFmtRaw : 'auto'
    let targetModel = String(rawArgs.model || preferredImg || 'gpt-image-2.6').trim()
    if ((outFmt === 'gif' || outFmt === 'svg') && !targetModel.toLowerCase().startsWith('gpt-image-2.6')) {
      targetModel = 'gpt-image-2.6'
    }
    const count = Math.max(1, Math.min(8, Math.round(Number(rawArgs.count) || 1)))
    const connId = String(rawArgs.connection_id || (targetModel === preferredImg ? preferredConn : '') || '').trim()
    return {
      media_type: 'image',
      ...(connId ? { connection_id: connId } : {}),
      model: targetModel,
      prompt: String(rawArgs.prompt || '').trim(),
      size: preset.value === 'auto' ? '1024x1024' : preset.value,
      aspect_ratio: validRatio,
      image_size: validRes,
      output_format: outFmt,
      ...(outFmt === 'gif' ? {
        gif_only: true,
        ...(Number(rawArgs.frame_count) > 0 ? { frame_count: Math.max(2, Math.min(64, Math.round(Number(rawArgs.frame_count)))) } : {}),
        ...(Number(rawArgs.frame_duration_ms) > 0 ? { frame_duration_ms: Math.max(20, Math.min(2000, Math.round(Number(rawArgs.frame_duration_ms)))) } : {}),
      } : {}),
      count,
      concurrency: Math.max(1, Math.min(8, count)),
    }
  }

  private async approveAgentSession(sessionId: string, payload: Record<string, any>) {
    const callId = String(payload.call_id || '')
    const hit = callId ? this.pendingApprovals.get(callId) : [...this.pendingApprovals.values()].find((v) => v.sessionId === sessionId)
    if (hit) {
      const preSession = await this.db.get('agent_sessions', sessionId) as Record<string, any> | undefined
      if (preSession) {
        preSession.status = 'running'
        preSession.updated_at = nowIso()
        await this.db.put('agent_sessions', preSession)
      }
      hit.resolve(payload)
      await new Promise((r) => window.setTimeout(r, 30))
      const latest = await this.db.get('agent_sessions', sessionId) as Record<string, any> | undefined
      if (!latest) throw new Error('对话不存在')
      return latest
    }

    // Offline fallback when pending approval promise is no longer in memory
    const session = await this.db.get('agent_sessions', sessionId) as Record<string, any> | undefined
    if (!session) throw new Error('对话不存在')
    const decision = String(payload.decision || 'approve').toLowerCase()
    const overrides = plainRecord(payload.arguments) ? payload.arguments : {}
    let handled = false
    for (const m of [...(session.messages || [])].reverse()) {
      if (m?.role !== 'assistant' || !Array.isArray(m.tool_calls)) continue
      for (const tc of m.tool_calls) {
        if (tc?.status === 'awaiting_approval' && (!callId || tc.id === callId)) {
          const mergedArgs = { ...(tc.arguments || {}), ...overrides }
          tc.arguments = mergedArgs
          if (decision === 'reject') {
            tc.status = 'rejected'
            tc.output = { rejected: true, note: '已取消本次工具调用' }
            m.content = m.content || '已取消本次工具调用，如需调整模型或方案请随时告诉我。'
          } else {
            try {
              const jobsArr = Array.isArray(m.jobs) ? [...m.jobs] : []
              if (tc.name === 'generate_video') {
                const job = await this.createJob({
                  media_type: 'video',
                  ...(mergedArgs.connection_id ? { connection_id: mergedArgs.connection_id } : {}),
                  model: mergedArgs.model || 'seedance2.5',
                  prompt: mergedArgs.prompt,
                  seconds: Number(mergedArgs.seconds) || 5,
                  resolution: mergedArgs.resolution || '720p',
                  aspect_ratio: mergedArgs.aspect_ratio || '16:9',
                })
                jobsArr.push({ id: job.id, media_type: 'video', model: job.model, connection_name: job.connection_name, prompt: mergedArgs.prompt, aspect_ratio: job.aspect_ratio, resolution: job.resolution, seconds: job.seconds })
                m.jobs = jobsArr
                tc.status = 'done'
                tc.output = { ok: true, job_id: job.id, model: job.model, connection_name: job.connection_name, status: job.status }
              } else {
                const jobSpec = this.resolveBrowserImageJobArgs(mergedArgs, String(mergedArgs.model || 'gpt-image-2.6'))
                const job = await this.createJob(jobSpec)
                jobsArr.push({
                  id: job.id,
                  media_type: 'image',
                  model: job.model,
                  connection_name: job.connection_name,
                  prompt: jobSpec.prompt,
                  aspect_ratio: jobSpec.aspect_ratio,
                  resolution: jobSpec.image_size,
                  output_format: jobSpec.output_format !== 'auto' ? jobSpec.output_format : '',
                  count: jobSpec.count,
                })
                m.jobs = jobsArr
                tc.status = 'done'
                tc.output = { ok: true, job_id: job.id, model: job.model, connection_name: job.connection_name, output_format: jobSpec.output_format !== 'auto' ? jobSpec.output_format : '', status: job.status }
              }
            } catch (e: any) {
              tc.status = 'error'
              tc.output = { error: String(e?.message || e) }
            }
          }
          m.status = 'done'
          m.thinking_done = true
          handled = true
          break
        }
      }
      if (handled) break
    }
    session.status = 'idle'
    session.updated_at = nowIso()
    await this.db.put('agent_sessions', session)
    return session
  }

  private async cancelAgentSession(sessionId: string) {
    for (const [cid, pending] of this.pendingApprovals.entries()) {
      if (pending.sessionId === sessionId) {
        pending.resolve({ decision: 'cancel' })
        this.pendingApprovals.delete(cid)
      }
    }
    const aborter = this.agentAborters.get(sessionId)
    if (aborter) {
      aborter.abort()
      this.agentAborters.delete(sessionId)
    }
    const session = await this.db.get('agent_sessions', sessionId) as Record<string, any> | undefined
    if (!session) throw new Error('对话不存在')
    session.status = 'idle'
    session.updated_at = nowIso()
    const msgs = Array.isArray(session.messages) ? session.messages : []
    const last = msgs[msgs.length - 1]
    if (last && last.role === 'assistant' && last.status === 'streaming') {
      last.status = 'stopped'
      last.stopped = true
      last.thinking_done = true
      if (!last.content && !(last.jobs?.length)) last.content = '已停止生成'
    }
    await this.db.put('agent_sessions', session)
    return session
  }

  private async deleteAgentSession(sessionId: string) {
    const aborter = this.agentAborters.get(sessionId)
    if (aborter) {
      aborter.abort()
      this.agentAborters.delete(sessionId)
    }
    await this.db.delete('agent_sessions', sessionId)
    return { id: sessionId, deleted: true }
  }

  private async agentChat(payload: Record<string, any>) {
    const message = String(payload.message || '').trim()
    if (!message) throw new Error('请输入对话内容')
    const model = String(payload.model || '').trim()
    if (!model) throw new Error('请先选择一个对话模型')
    const sid = String(payload.session_id || '') || randomId().slice(0, 16)
    const now = nowIso()
    const existing = await this.db.get('agent_sessions', sid) as Record<string, any> | undefined
    const greetings = new Set(['你好', '您好', 'hi', 'hello', 'hey', '嗨', '在吗', '测试'])
    const cleanInput = message.replace(/[!！?？.。,，~～]+$/g, '').trim()
    const isGreeting = greetings.has(cleanInput.toLowerCase()) || cleanInput.length <= 2
    const autoTitle = isGreeting ? '新对话' : message.replace(/^(帮我|请帮我|请|我想|我要)\s*/, '').split(/[\n。！？!?；;]/)[0].trim().slice(0, 18) || message.slice(0, 18)
    const session: Record<string, any> = existing || {
      id: sid,
      title: autoTitle,
      has_topic: !isGreeting,
      engine: 'api',
      model,
      status: 'running',
      created_at: now,
      updated_at: now,
      messages: [],
    }
    if (existing && !existing.has_topic && !isGreeting) {
      session.title = autoTitle
      session.has_topic = true
    }
    const assistantId = randomId().slice(0, 12)
    session.model = model
    session.status = 'running'
    session.updated_at = now
    session.messages.push({ id: randomId().slice(0, 12), role: 'user', content: message, asset_ids: payload.asset_ids || [], created_at: now })
    session.messages.push({
      id: assistantId,
      role: 'assistant',
      engine: 'api',
      model,
      status: 'streaming',
      thinking: '',
      thinking_done: false,
      thinking_seconds: 0,
      content: '',
      tool_calls: [],
      jobs: [],
      stopped: false,
      created_at: now,
    })
    await this.db.put('agent_sessions', session)
    const controller = new AbortController()
    this.agentAborters.set(sid, controller)
    void this.runBrowserAgentTurn(sid, assistantId, model, payload.connection_id, controller, Boolean(payload.auto_approve), {
      reasoningEffort: String(payload.reasoning_effort || 'auto'),
      preferredImageModel: String(payload.preferred_image_model || ''),
      preferredImageConn: String(payload.preferred_image_connection_id || ''),
      preferredVideoModel: String(payload.preferred_video_model || ''),
      preferredVideoConn: String(payload.preferred_video_connection_id || ''),
    }).finally(() => {
      if (this.agentAborters.get(sid) === controller) this.agentAborters.delete(sid)
    })
    return session
  }

  private async blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = () => reject(reader.error || new Error('读取图片失败'))
      reader.readAsDataURL(blob)
    })
  }

  private async runBrowserAgentTurn(
    sessionId: string,
    assistantId: string,
    model: string,
    connectionId: unknown,
    controller: AbortController,
    initialAutoApprove = false,
    extra: {
      reasoningEffort?: string
      preferredImageModel?: string
      preferredImageConn?: string
      preferredVideoModel?: string
      preferredVideoConn?: string
    } = {},
  ) {
    const updateLive = async (patch: Record<string, any>) => {
      const s = await this.db.get('agent_sessions', sessionId) as Record<string, any> | undefined
      if (!s) return
      const target = (s.messages || []).find((m: any) => m.id === assistantId)
      if (target) Object.assign(target, patch)
      s.updated_at = nowIso()
      await this.db.put('agent_sessions', s)
    }

    try {
      const { connection, apiKey } = await this.resolveConnection(connectionId, model)
      const session = await this.db.get('agent_sessions', sessionId) as Record<string, any>
      const snap = await this.settingsSnapshot()
      const preferredImg = extra.preferredImageModel
        || (snap.keyring?.image_models || []).find((m: string) => ['gpt-image-2.6', 'gpt-image-2.5', 'gpt-image-2', 'seedream-5.5', 'nano-banana-pro'].includes(m))
        || snap.keyring?.image_models?.[0]
        || 'gpt-image-2.6'
      const preferredVid = extra.preferredVideoModel || snap.keyring?.video_models?.[0] || 'seedance2.5'
      const tools = [
        {
          type: 'function',
          function: {
            name: 'fetch_webpage',
            description: '读取指定公网 http/https 网页的正文内容',
            parameters: {
              type: 'object',
              properties: { url: { type: 'string' } },
              required: ['url'],
            },
          },
        },
        {
          type: 'function',
          function: {
            name: 'search_prompt_library',
            description: '检索内置精选提示词库模板（如手绘地图、海报、摄影等）',
            parameters: {
              type: 'object',
              properties: { keyword: { type: 'string' }, limit: { type: 'integer' } },
            },
          },
        },
        {
          type: 'function',
          function: {
            name: 'generate_image',
            description: '在工作台中提交图片生成任务（异步立即返回任务卡片）。gpt-image-2.6 原生支持 output_format="svg" 矢量图与 output_format="gif" 动图；若用户同时需要 SVG 和 GIF，请分别调用两次 generate_image。',
            parameters: {
              type: 'object',
              properties: {
                prompt: { type: 'string', description: '详细的画面描述提示词' },
                model: { type: 'string', description: '可选图像模型，如 gpt-image-2.6、gpt-image-2、seedream-5.5、grok-imagine-image-2.0、nano-banana-pro' },
                aspect_ratio: { type: 'string', description: '画面比例，如 1:1、16:9、9:16、4:3、3:4、3:2、2:3、21:9' },
                resolution: { type: 'string', enum: ['1K', '2K', '4K'], description: '清晰度档位，默认 1K' },
                output_format: { type: 'string', enum: ['auto', 'png', 'jpeg', 'webp', 'gif', 'svg'], description: '输出格式；gif 与 svg 仅限 gpt-image-2.6 系列' },
                frame_count: { type: 'integer', description: '可选：GIF 帧数（2-64，仅 output_format=gif 生效）' },
                frame_duration_ms: { type: 'integer', description: '可选：GIF 单帧间隔毫秒（20-2000，仅 output_format=gif 生效）' },
                count: { type: 'integer', description: '生成张数 (1-8)，默认 1' },
              },
              required: ['prompt'],
            },
          },
        },
        {
          type: 'function',
          function: {
            name: 'generate_video',
            description: '提交视频生成任务',
            parameters: {
              type: 'object',
              properties: { prompt: { type: 'string' }, model: { type: 'string' }, seconds: { type: 'integer' }, resolution: { type: 'string' }, aspect_ratio: { type: 'string' } },
              required: ['prompt'],
            },
          },
        },
      ]
      const rawHistory = (session.messages || [])
        .filter((m: any) => m.id !== assistantId && (String(m.content || '').trim() || (Array.isArray(m.asset_ids) && m.asset_ids.length)) && !m.is_error)
        .slice(-14)
      const historyMsgs: Array<Record<string, any>> = []
      for (const m of rawHistory) {
        if (m.role === 'user' && Array.isArray(m.asset_ids) && m.asset_ids.length) {
          const parts: Array<Record<string, any>> = []
          if (String(m.content || '').trim()) parts.push({ type: 'text', text: String(m.content) })
          for (const aid of m.asset_ids.slice(0, 4)) {
            const imgRec = await this.db.get('images', String(aid)) as StoredImage | undefined
            if (imgRec?.blob) {
              try {
                const durl = await this.blobToDataUrl(imgRec.blob)
                if (durl.startsWith('data:image/')) {
                  parts.push({ type: 'image_url', image_url: { url: durl } })
                }
              } catch {}
            }
          }
          historyMsgs.push({ role: 'user', content: parts.length > 1 ? parts : String(m.content || '') })
        } else {
          historyMsgs.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '') })
        }
      }
      const messages: Array<Record<string, any>> = [
        {
          role: 'system',
          content: (
            '你是「小恐龙 Agent」，小恐龙工作台内置的多模态创作助手，可自然解答问题、读取网页、检索提示词库，并在用户需要时调用 generate_image 出图、调用 generate_video 出视频。\n'
            + '重要规则：\n'
            + '1. 当用户需要生成多张图片（如 2 张、4 张）时，通过 generate_image 的 count 参数控制并发生成张数；此时 prompt 只描述单张独立画面的主体与构图，切勿在 prompt 内写“生成4张图/四宫格拼图”（除非用户明确要求单张多宫格拼图）。\n'
            + '2. gpt-image-2.6 原生支持 output_format="svg"（矢量图）与 output_format="gif"（多帧循环动图）；若用户同时要求 SVG 和 GIF 两种格式，请分别发起两次独立的 generate_image 调用。普通问答请用清晰简洁的 Markdown 排版。'
          ),
        },
        ...historyMsgs,
      ]
      const createdJobs: Array<Record<string, any>> = []
      const traces: Array<Record<string, any>> = []
      let accumulatedText = ''
      let accumulatedThinking = ''

      const effort = String(extra.reasoningEffort || 'auto').toLowerCase()
      for (let step = 0; step < 4; step += 1) {
        const reqBody: Record<string, any> = { model, messages, tools, stream: true }
        if (effort && effort !== 'auto') {
          reqBody.reasoning_effort = ['xhigh', 'max', 'ultra'].includes(effort) ? 'xhigh' : effort
        }
        const stepTimeoutCtrl = new AbortController()
        const onOuterAbort = () => stepTimeoutCtrl.abort()
        controller.signal.addEventListener('abort', onOuterAbort, { once: true })
        const stepTimer = window.setTimeout(() => stepTimeoutCtrl.abort(), 110_000)
        let res: Response
        try {
          res = await connectionFetch(apiUrl(connection.base_url, '/v1/chat/completions'), {
            method: 'POST',
            headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' },
            body: JSON.stringify(reqBody),
            credentials: 'omit',
            signal: stepTimeoutCtrl.signal,
          })
          if (!res.ok && reqBody.reasoning_effort && [400, 422].includes(res.status)) {
            delete reqBody.reasoning_effort
            res = await connectionFetch(apiUrl(connection.base_url, '/v1/chat/completions'), {
              method: 'POST',
              headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' },
              body: JSON.stringify(reqBody),
              credentials: 'omit',
              signal: stepTimeoutCtrl.signal,
            })
          }
          if (!res.ok) {
            if (step >= 1 && (createdJobs.length || traces.length)) {
              window.clearTimeout(stepTimer)
              controller.signal.removeEventListener('abort', onOuterAbort)
              break
            }
            throw await responseError(res)
          }
        } catch (stepErr: any) {
          window.clearTimeout(stepTimer)
          controller.signal.removeEventListener('abort', onOuterAbort)
          if (step >= 1 && !controller.signal.aborted && (createdJobs.length || traces.length)) {
            break
          }
          throw stepErr
        }

        const ctype = (res.headers.get('Content-Type') || '').toLowerCase()
        let stepRaw = ''
        let stepReasoning = ''
        const toolAccum = new Map<number, { id: string; type: string; function: { name: string; arguments: string } }>()
        let thinkStart = 0

        if (ctype.includes('text/event-stream') && res.body) {
          const reader = res.body.getReader()
          let buf = ''
          let lastFlush = 0
          while (true) {
            const { value, done } = await reader.read()
            if (done) break
            buf += decoder.decode(value, { stream: true })
            const lines = buf.split('\n')
            buf = lines.pop() || ''
            for (const rawLine of lines) {
              const line = rawLine.trim()
              if (!line.startsWith('data:')) continue
              const dataStr = line.slice(5).trim()
              if (!dataStr || dataStr === '[DONE]') continue
              try {
                const chunk = JSON.parse(dataStr)
                const delta = chunk?.choices?.[0]?.delta || {}
                const rPiece = delta.reasoning_content || delta.reasoning || delta.thinking || ''
                if (typeof rPiece === 'string' && rPiece) {
                  if (!thinkStart) thinkStart = performance.now()
                  if (stepReasoning.trimEnd().endsWith('**') && rPiece.trimStart().startsWith('**')) {
                    stepReasoning = `${stepReasoning.trimEnd()}\n\n${rPiece.trimStart()}`
                  } else {
                    stepReasoning += rPiece
                  }
                }
                if (typeof delta.content === 'string' && delta.content) stepRaw += delta.content
                if (Array.isArray(delta.tool_calls)) {
                  for (const tc of delta.tool_calls) {
                    const idx = Number(tc?.index || 0)
                    const cur = toolAccum.get(idx) || { id: '', type: 'function', function: { name: '', arguments: '' } }
                    if (tc?.id) cur.id = String(tc.id)
                    if (tc?.function?.name) cur.function.name += String(tc.function.name)
                    if (tc?.function?.arguments) cur.function.arguments += String(tc.function.arguments)
                    toolAccum.set(idx, cur)
                  }
                }
              } catch {}
            }
            const nowMs = performance.now()
            if (nowMs - lastFlush > 90) {
              lastFlush = nowMs
              await updateLive({
                thinking: [accumulatedThinking, stepReasoning].filter(Boolean).join('\n\n'),
                thinking_seconds: thinkStart ? Math.round((nowMs - thinkStart) / 100) / 10 : 0,
                thinking_done: Boolean(stepRaw || toolAccum.size),
                content: [accumulatedText, stepRaw].filter(Boolean).join('\n\n'),
              })
            }
          }
        } else {
          const data = await res.json()
          const msg = data?.choices?.[0]?.message || {}
          stepReasoning = String(msg.reasoning_content || msg.reasoning || msg.thinking || '')
          stepRaw = String(msg.content || '')
          if (Array.isArray(msg.tool_calls)) {
            msg.tool_calls.forEach((tc: any, i: number) => toolAccum.set(i, tc))
          }
        }
        window.clearTimeout(stepTimer)
        controller.signal.removeEventListener('abort', onOuterAbort)

        if (stepReasoning) accumulatedThinking = [accumulatedThinking, stepReasoning].filter(Boolean).join('\n\n')
        if (stepRaw.trim()) accumulatedText = [accumulatedText, stepRaw.trim()].filter(Boolean).join('\n\n')
        const calls = [...toolAccum.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => ({
          ...v,
          id: v.id || `call_${randomId().slice(0, 8)}`,
        })).filter((c) => c.function?.name)

        if (!calls.length) break
        messages.push({ role: 'assistant', content: stepRaw || '', tool_calls: calls })
        let autoApprove = initialAutoApprove
        for (const call of calls) {
          const fnName = String(call?.function?.name || '')
          const callId = String(call?.id || `call_${randomId().slice(0, 8)}`)
          let args = (() => { try { return JSON.parse(call?.function?.arguments || '{}') } catch { return {} } })()
          if (fnName === 'generate_image') {
            args.aspect_ratio = String(args.aspect_ratio || '1:1')
            args.resolution = ['1K', '2K', '4K'].includes(String(args.resolution || '').toUpperCase()) ? String(args.resolution).toUpperCase() : '1K'
            args.count = Math.max(1, Math.min(8, Math.round(Number(args.count) || 1)))
            const fmt = String(args.output_format || '').toLowerCase()
            if (['gif', 'svg'].includes(fmt)) {
              args.model = 'gpt-image-2.6'
            } else if (!args.model) {
              args.model = preferredImg
            }
          }
          if (fnName === 'generate_video' && !args.model) args.model = preferredVid
          const traceEntry: Record<string, any> = { id: callId, name: fnName, arguments: args, status: autoApprove ? 'running' : 'awaiting_approval', output: null }
          traces.push(traceEntry)

          if (!autoApprove && (fnName === 'generate_image' || fnName === 'generate_video')) {
            const waitingSess = await this.db.get('agent_sessions', sessionId) as Record<string, any> | undefined
            if (waitingSess) {
              waitingSess.status = 'awaiting_approval'
              const tMsg = (waitingSess.messages || []).find((m: any) => m.id === assistantId)
              if (tMsg) {
                tMsg.thinking_done = true
                tMsg.tool_calls = [...traces]
              }
              await this.db.put('agent_sessions', waitingSess)
            }
            const decisionPayload = await new Promise<any>((resolve) => {
              this.pendingApprovals.set(callId, { sessionId, resolve })
            })
            this.pendingApprovals.delete(callId)
            if (decisionPayload?.decision === 'cancel' || controller.signal.aborted) return
            if (decisionPayload?.auto_approve) autoApprove = true
            if (decisionPayload?.arguments && typeof decisionPayload.arguments === 'object') {
              args = { ...args, ...decisionPayload.arguments }
              traceEntry.arguments = args
            }
            const resumedSess = await this.db.get('agent_sessions', sessionId) as Record<string, any> | undefined
            if (resumedSess && resumedSess.status !== 'running') {
              resumedSess.status = 'running'
              resumedSess.updated_at = nowIso()
              await this.db.put('agent_sessions', resumedSess)
            }
            if (decisionPayload?.decision === 'reject') {
              traceEntry.status = 'rejected'
              const rejOut = { rejected: true, note: '用户取消了本次工具调用' }
              traceEntry.output = rejOut
              await updateLive({ tool_calls: [...traces] })
              messages.push({ role: 'tool', tool_call_id: callId, content: JSON.stringify(rejOut) })
              continue
            }
          }

          traceEntry.status = 'running'
          await updateLive({ thinking_done: true, tool_calls: [...traces] })
          let out: Record<string, any> = { error: 'unknown tool' }
          if (fnName === 'fetch_webpage' && args.url) {
            try {
              const r = await fetch(`https://r.jina.ai/${String(args.url).trim()}`, { credentials: 'omit', signal: controller.signal })
              const txt = (await r.text()).slice(0, 7000)
              out = { ok: true, url: args.url, content: txt }
            } catch (e: any) {
              out = { error: String(e?.message || e) }
            }
          } else if (fnName === 'search_prompt_library') {
            try {
              const lib = await this.loadPromptLibrary()
              const kw = String(args.keyword || '').trim().toLowerCase()
              const matched = (lib.items || [])
                .filter((it) => !kw || `${it.title} ${it.prompt} ${it.category || ''}`.toLowerCase().includes(kw))
                .slice(0, Math.max(1, Math.min(6, Number(args.limit) || 5)))
                .map((it) => ({ id: it.id, title: it.title, category: it.category || '', prompt: String(it.prompt || '').slice(0, 1500) }))
              out = { ok: true, keyword: kw, count: matched.length, prompts: matched }
            } catch (e: any) {
              out = { error: String(e?.message || e) }
            }
          } else if (fnName === 'generate_image' && args.prompt) {
            try {
              const jobSpec = this.resolveBrowserImageJobArgs(args, preferredImg, extra.preferredImageConn || '')
              const job = await this.createJob(jobSpec)
              createdJobs.push({
                id: job.id,
                media_type: 'image',
                model: job.model,
                connection_id: job.connection_id,
                connection_name: job.connection_name,
                prompt: jobSpec.prompt,
                aspect_ratio: jobSpec.aspect_ratio,
                resolution: jobSpec.image_size,
                output_format: jobSpec.output_format !== 'auto' ? jobSpec.output_format : '',
                size: jobSpec.size,
                count: jobSpec.count,
              })
              out = {
                ok: true,
                job_id: job.id,
                model: job.model,
                connection_name: job.connection_name,
                aspect_ratio: jobSpec.aspect_ratio,
                resolution: jobSpec.image_size,
                output_format: jobSpec.output_format !== 'auto' ? jobSpec.output_format : '',
                count: jobSpec.count,
                status: job.status,
              }
            } catch (e: any) {
              out = { error: String(e?.message || e) }
            }
          } else if (fnName === 'generate_video' && args.prompt) {
            try {
              const job = await this.createJob({
                media_type: 'video',
                ...(args.connection_id ? { connection_id: args.connection_id } : (extra.preferredVideoConn ? { connection_id: extra.preferredVideoConn } : {})),
                model: args.model || preferredVid,
                prompt: args.prompt,
                seconds: Number(args.seconds) || 5,
                resolution: args.resolution || '720p',
                aspect_ratio: args.aspect_ratio || '16:9',
              })
              createdJobs.push({
                id: job.id,
                media_type: 'video',
                model: job.model,
                connection_id: job.connection_id,
                connection_name: job.connection_name,
                prompt: args.prompt,
                aspect_ratio: job.aspect_ratio,
                resolution: job.resolution,
                seconds: job.seconds,
              })
              out = { ok: true, job_id: job.id, model: job.model, connection_name: job.connection_name, status: job.status }
            } catch (e: any) {
              out = { error: String(e?.message || e) }
            }
          }
          traceEntry.status = out.error ? 'error' : 'done'
          traceEntry.output = out
          await updateLive({ tool_calls: [...traces], jobs: [...createdJobs] })
          messages.push({ role: 'tool', tool_call_id: callId, content: JSON.stringify(out) })
        }

        const stepTraces = traces.slice(-calls.length)
        const onlyMediaTools = calls.every((c) => ['generate_image', 'generate_video'].includes(String(c?.function?.name || '')))
        const anyStepErrOrReject = stepTraces.some((t) => t.status === 'error' || t.status === 'rejected')
        if (onlyMediaTools && createdJobs.length > 0 && !anyStepErrOrReject) {
          break
        }
      }

      const updated = await this.db.get('agent_sessions', sessionId) as Record<string, any> | undefined
      if (!updated) return
      updated.status = 'idle'
      updated.updated_at = nowIso()
      const target = (updated.messages || []).find((m: any) => m.id === assistantId)
      if (target) {
        Object.assign(target, {
          status: 'done',
          thinking: accumulatedThinking,
          thinking_done: true,
          content: accumulatedText || (createdJobs.length ? '已为你提交创作任务，下方卡片可实时查看渲染进度。' : ''),
          tool_calls: traces,
          jobs: createdJobs,
        })
      }
      await this.db.put('agent_sessions', updated)
    } catch (error: any) {
      if (controller.signal.aborted || error?.name === 'AbortError') return
      const updated = await this.db.get('agent_sessions', sessionId) as Record<string, any> | undefined
      if (!updated) return
      updated.status = 'error'
      updated.updated_at = nowIso()
      const target = (updated.messages || []).find((m: any) => m.id === assistantId)
      if (target) {
        const errText = String(error?.message || error)
        if (Array.isArray(target.tool_calls)) {
          for (const tc of target.tool_calls) {
            if (tc?.status === 'running' || tc?.status === 'awaiting_approval') {
              tc.status = 'error'
              tc.output = tc.output || { error: errText }
            }
          }
        }
        Object.assign(target, {
          status: 'error',
          is_error: !target.content,
          thinking_done: true,
          content: target.content ? `${target.content}\n\n> 请求中断：${errText}` : `请求失败：${errText}`,
        })
      }
      await this.db.put('agent_sessions', updated)
    }
  }

  private async generationError(response: Response) {
    const error: any = await responseError(response)
    error.transient = response.status === 429 || response.status >= 500
    throw error
  }
}

export async function createStudioRuntime(token: string): Promise<StudioRuntime> {
  if (token && token !== '__KLONG_TOKEN__') return new LocalRuntime(token)
  return new BrowserRuntime().initialize()
}
