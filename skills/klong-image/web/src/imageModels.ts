export type ImageModelProtocol = 'openai' | 'gemini'
export type ImageQuality = 'auto' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export type ModelKind = 'image' | 'video' | 'chat'

export type VideoModelSpec = {
  label: string
  resolutions: string[]
  ratios: string[]
  min_seconds: number
  max_seconds: number
  default_seconds: number
  modes: string[]
  supports_reference_images: boolean
  supports_last_frame?: boolean
}

export type CatalogModelEntry = {
  id: string
  kind: ModelKind
  protocol: string
  groups: string[]
  endpoints: string[]
  tags: string[]
  description: string
  video_spec?: VideoModelSpec
}

const MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,119}$/
const QUALITY_OPTIONS: Readonly<Record<string, readonly ImageQuality[]>> = {
  'gpt-image-2': ['auto', 'low', 'medium', 'high'],
  'gpt-image-2-1k': ['auto', 'low', 'medium', 'high'],
  'gpt-image-2-exact': ['auto', 'low', 'medium', 'high'],
  'gpt-image-2-high': ['auto', 'medium', 'high'],
  'gpt-image-2.5': ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
  'gpt-image-2.5-1k': ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
  'gpt-image-2.5-exact': ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
  'gpt-image-2.5-flare': ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
  'gpt-image-2.5-sunburst': ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
  'gpt-image-2.5-flare-open': ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
  'gpt-image-2.5-sunburst-open': ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
  'gpt-image-2.6': ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
  'gpt-image-2.6-1k': ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
  'gpt-image-2.6-exact': ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
  'gpt-image-2.6-flare': ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
  'gpt-image-2.6-sunburst': ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
  'gpt-image-2.6-flare-open': ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
  'gpt-image-2.6-sunburst-open': ['auto', 'low', 'medium', 'high', 'xhigh', 'max'],
  'seedream-5.5': ['auto', 'high'],
  'seedream-5.5-b': ['auto', 'high'],
  'seedream-5.0-pro': ['auto', 'high'],
}

export const BUILTIN_VIDEO_SPECS: Record<string, VideoModelSpec> = {
  'seedance2.5': {
    label: 'Seedance 2.5',
    resolutions: ['480p', '720p', '1080p', '4k'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    min_seconds: 4,
    max_seconds: 30,
    default_seconds: 5,
    modes: ['generate', 'edit', 'extend'],
    supports_reference_images: true,
  },
  'seedance2.5-flash': {
    label: 'Seedance 2.5 Flash',
    resolutions: ['480p', '720p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    min_seconds: 4,
    max_seconds: 30,
    default_seconds: 5,
    modes: ['generate', 'edit', 'extend'],
    supports_reference_images: true,
  },
  'seedance2.5-flash-fixed': {
    label: 'Seedance 2.5 Flash Fixed',
    resolutions: ['720p'],
    ratios: ['16:9', '9:16', '4:3', '3:4', '1:1'],
    min_seconds: 4,
    max_seconds: 30,
    default_seconds: 5,
    modes: ['generate', 'edit', 'extend'],
    supports_reference_images: true,
    supports_last_frame: true,
  },
  'seedance2.0': {
    label: 'Seedance 2.0',
    resolutions: ['480p', '720p', '1080p', '4k'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    min_seconds: 4,
    max_seconds: 15,
    default_seconds: 5,
    modes: ['generate', 'edit', 'extend'],
    supports_reference_images: true,
    supports_last_frame: true,
  },
  'seedance2.0-fast': {
    label: 'Seedance 2.0 Fast',
    resolutions: ['480p', '720p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    min_seconds: 4,
    max_seconds: 15,
    default_seconds: 5,
    modes: ['generate', 'edit', 'extend'],
    supports_reference_images: true,
  },
  'seedance2.0-mini': {
    label: 'Seedance 2.0 Mini',
    resolutions: ['480p', '720p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    min_seconds: 4,
    max_seconds: 15,
    default_seconds: 5,
    modes: ['generate', 'edit', 'extend'],
    supports_reference_images: true,
  },
  'grok-imagine-video-1.5': {
    label: 'Grok Imagine Video 1.5',
    resolutions: ['480p', '720p', '1080p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3'],
    min_seconds: 1,
    max_seconds: 15,
    default_seconds: 6,
    modes: ['generate'],
    supports_reference_images: true,
    supports_last_frame: true,
  },
  'wan-3.0': {
    label: 'Wan 3.0',
    resolutions: ['480p', '720p', '1080p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    min_seconds: 2,
    max_seconds: 30,
    default_seconds: 5,
    modes: ['generate'],
    supports_reference_images: true,
  },
  'magi2': {
    label: 'MAGI-2',
    resolutions: ['1080p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    min_seconds: 4,
    max_seconds: 30,
    default_seconds: 5,
    modes: ['generate'],
    supports_reference_images: true,
  },
  'minimax-h3': {
    label: 'MiniMax H3',
    resolutions: ['480p', '768p', '1088p', '1440p'],
    ratios: ['16:9', '9:16'],
    min_seconds: 3,
    max_seconds: 15,
    default_seconds: 5,
    modes: ['generate'],
    supports_reference_images: true,
  },
  'muse-video': {
    label: 'Muse Video',
    resolutions: ['720p', '1080p'],
    ratios: ['16:9', '9:16'],
    min_seconds: 4,
    max_seconds: 10,
    default_seconds: 6,
    modes: ['generate'],
    supports_reference_images: true,
  },
}

const dynamicCatalog = new Map<string, CatalogModelEntry>()

export function updateDynamicModelCatalog(entries: CatalogModelEntry[]) {
  dynamicCatalog.clear()
  for (const entry of entries) {
    if (entry?.id) dynamicCatalog.set(entry.id.toLocaleLowerCase(), entry)
  }
}

export function getCatalogModel(value: unknown): CatalogModelEntry | undefined {
  const key = String(value || '').trim().toLocaleLowerCase()
  return key ? dynamicCatalog.get(key) : undefined
}

export function isEmbeddingModel(id: string) {
  return /(?:^|[-_./])embeddings?(?:$|[-_./])/i.test(id)
}

export function classifyModelKind(value: unknown): ModelKind | null {
  const model = String(value || '').trim().toLocaleLowerCase()
  if (!MODEL_ID_PATTERN.test(model) || isEmbeddingModel(model)) return null
  if (model.startsWith('gpt-') && !model.startsWith('gpt-image-')) return 'chat'
  const catalogHit = dynamicCatalog.get(model)
  if (catalogHit) return catalogHit.kind
  if (model in BUILTIN_VIDEO_SPECS || ['seedance', 'grok-imagine-video', 'wan-', 'magi', 'minimax-h', 'muse-video', 'sora', 'veo', 'kling', 'vidu'].some((p) => model.startsWith(p))) {
    return 'video'
  }
  if (model.startsWith('gpt-image-') && !model.includes('-codex')) return 'image'
  if (/^imagen(?:-|$)/.test(model)) return 'image'
  if (model.startsWith('nano-banana') || model.startsWith('nana-banana') || model.startsWith('seedream') || model.startsWith('grok-imagine-image')) return 'image'
  if (model.startsWith('gemini-') && (model.includes('image') || model.includes('banana'))) return 'image'
  return 'chat'
}

export function imageModelProtocol(value: unknown): ImageModelProtocol | null {
  const model = String(value || '').trim().toLocaleLowerCase()
  if (!MODEL_ID_PATTERN.test(model)) return null
  const catalogHit = dynamicCatalog.get(model)
  if (catalogHit && catalogHit.kind === 'image') {
    if (String(catalogHit.description || '').toLowerCase().includes('仅支持 openai')) {
      return 'openai'
    }
    return catalogHit.protocol === 'gemini' ? 'gemini' : 'openai'
  }
  if (model.startsWith('gpt-image-') && !model.includes('-codex')) return 'openai'
  if (model.startsWith('nano-banana') || model.startsWith('nana-banana') || model.startsWith('seedream') || model.startsWith('grok-imagine-image')) return 'openai'
  if (model.startsWith('gemini-') && (model.includes('banana') || model.includes('image'))) return 'gemini'
  return null
}

export function videoModelSpec(value: unknown): VideoModelSpec {
  const raw = String(value || '').trim()
  const model = raw.toLocaleLowerCase()
  const catalogHit = dynamicCatalog.get(model)
  if (catalogHit?.video_spec) return catalogHit.video_spec
  if (model in BUILTIN_VIDEO_SPECS) return BUILTIN_VIDEO_SPECS[model]
  if (model.startsWith('seedance2.5')) return BUILTIN_VIDEO_SPECS['seedance2.5']
  if (model.startsWith('seedance')) return BUILTIN_VIDEO_SPECS['seedance2.0']
  if (model.startsWith('grok-imagine-video')) return BUILTIN_VIDEO_SPECS['grok-imagine-video-1.5']
  if (model.startsWith('wan-')) return BUILTIN_VIDEO_SPECS['wan-3.0']
  return {
    label: raw || 'Video Model',
    resolutions: ['480p', '720p', '1080p'],
    ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
    min_seconds: 4,
    max_seconds: 15,
    default_seconds: 5,
    modes: ['generate'],
    supports_reference_images: true,
  }
}

export function fallbackModelGroups(value: unknown): string[] {
  const model = String(value || '').trim().toLocaleLowerCase()
  if (!model) return []
  if (model.startsWith('gpt-image-') && !model.includes('-codex')) {
    if (model.endsWith('-open')) return ['gpt-image 官转', 'gpt-image']
    return ['gpt-image']
  }
  if (model.startsWith('seedream-') || model.startsWith('grok-imagine-image') || model.startsWith('nano-banana') || model.startsWith('nana-banana') || model.startsWith('gemini-nano-banana')) {
    return ['画图分组']
  }
  if (model.startsWith('gemini-') && model.includes('image')) {
    return ['香蕉分组', '香蕉2大甩卖']
  }
  if (model in BUILTIN_VIDEO_SPECS || ['seedance', 'grok-imagine-video', 'wan-', 'magi', 'minimax-h', 'muse-video', 'sora', 'veo', 'kling', 'vidu'].some((p) => model.startsWith(p))) {
    return ['视频分组']
  }
  if (model.startsWith('gpt-6') || model.startsWith('gpt-5')) {
    return ['codex-pro-max', 'codex-pro']
  }
  if (model.startsWith('claude-')) {
    return ['cc max', 'kiro']
  }
  if (model.startsWith('gemini-')) {
    return ['gemini']
  }
  return []
}

export function inferDetectedGroups(rawModels: string[]): string[] {
  const groupVotes = new Map<string, number>()
  const groupTotals = new Map<string, number>()

  for (const entry of dynamicCatalog.values()) {
    for (const g of entry.groups || []) {
      groupTotals.set(g, (groupTotals.get(g) || 0) + 1)
    }
  }

  const seen = new Set<string>()
  const validModels: string[] = []
  for (const raw of rawModels) {
    const model = String(raw || '').trim()
    if (!model || seen.has(model)) continue
    seen.add(model)
    validModels.push(model)
    const hit = dynamicCatalog.get(model.toLocaleLowerCase())
    const groups = hit?.groups?.length ? hit.groups : fallbackModelGroups(model)
    for (const g of groups) {
      groupVotes.set(g, (groupVotes.get(g) || 0) + 1)
    }
  }

  const scored: Array<{ coverage: number; hits: number; name: string }> = []
  for (const [name, hits] of groupVotes.entries()) {
    const total = Math.max(1, groupTotals.get(name) || validModels.length || 1)
    const coverage = hits / total
    if (coverage >= 0.45 || (hits >= 2 && hits >= validModels.length * 0.5) || (!groupTotals.has(name) && hits >= Math.max(1, Math.ceil(validModels.length * 0.5)))) {
      scored.push({ coverage, hits, name })
    }
  }
  scored.sort((a, b) => (b.coverage - a.coverage) || (b.hits - a.hits) || a.name.localeCompare(b.name, 'zh-CN'))
  const detected = scored.slice(0, 4).map((s) => s.name)
  if (!detected.length && groupVotes.size) {
    let bestName = ''
    let bestHits = -1
    for (const [name, hits] of groupVotes.entries()) {
      if (hits > bestHits) {
        bestHits = hits
        bestName = name
      }
    }
    if (bestName) detected.push(bestName)
  }
  return detected
}

export function partitionModels(items: unknown[]) {
  const image_models: string[] = []
  const video_models: string[] = []
  const chat_models: string[] = []
  const embedding_models: string[] = []
  const all_models: string[] = []
  const seen = new Set<string>()
  let skipped = 0
  for (const item of items) {
    const entry = item as Record<string, unknown> | null
    const id = typeof item === 'string' ? item : entry?.id
    const model = typeof id === 'string' ? id.trim() : ''
    if (seen.has(model)) continue
    const modalities = (entry?.architecture as { output_modalities?: unknown } | undefined)?.output_modalities ?? entry?.output_modalities
    if (MODEL_ID_PATTERN.test(model.toLowerCase()) && (isEmbeddingModel(model) || entry?.type === 'embedding'
      || Array.isArray(modalities) && modalities.includes('embedding'))) {
      seen.add(model)
      embedding_models.push(model)
      continue
    }
    let kind = classifyModelKind(model)
    if (!kind) { skipped++; continue }
    const outputs = modalities
    const endpoints = Array.isArray(entry?.supported_endpoint_types) ? entry.supported_endpoint_types : []
    if ((Array.isArray(outputs) && outputs.includes('video')) || endpoints.includes('video-generation')) kind = 'video'
    else if ((Array.isArray(outputs) && outputs.includes('image')) || endpoints.includes('image-generation')) kind = 'image'
    else if (entry?.type === 'image' || entry?.type === 'video' || entry?.type === 'chat') kind = entry.type
    seen.add(model)
    all_models.push(model)
    if (kind === 'image') image_models.push(model)
    else if (kind === 'video') video_models.push(model)
    else chat_models.push(model)
  }
  const detected_groups = inferDetectedGroups(all_models)
  return { all_models, image_models, video_models, chat_models, embedding_models, detected_groups, skipped }
}

export function imageModelIds(items: unknown[]): string[] {
  return partitionModels(items).image_models
}

export function isExactImageModel(value: unknown): boolean {
  const model = String(value || '').trim().toLocaleLowerCase()
  return model.startsWith('gpt-image-') && model.endsWith('-exact')
}

export function isGptImageModel(value: unknown): boolean {
  const model = String(value || '').trim().toLocaleLowerCase()
  return model.startsWith('gpt-image-') && !model.includes('-codex')
}

export function isGptImage26Model(value: unknown): boolean {
  const model = String(value || '').trim().toLocaleLowerCase()
  return model.startsWith('gpt-image-2.6') && !model.includes('-codex')
}

export function isNanoBananaModel(value: unknown): boolean {
  const model = String(value || '').trim().toLocaleLowerCase()
  return model.startsWith('nano-banana') || model.startsWith('nana-banana') || model.startsWith('gemini-nano-banana')
}

export function normalizeNanoBananaSize(value: unknown): string {
  const size = String(value || '').trim()
  if (!size || size === 'auto') return ''
  const dimensions = size.match(/^(\d+)\s*[xX×]\s*(\d+)$/)
  if (dimensions && !/^0+$/.test(dimensions[1]) && !/^0+$/.test(dimensions[2])) {
    return `${dimensions[1].replace(/^0+(?=\d)/, '')}x${dimensions[2].replace(/^0+(?=\d)/, '')}`
  }
  const ratio = size.match(/^(\d+)\s*:\s*(\d+)$/)
  if (ratio && !/^0+$/.test(ratio[1]) && !/^0+$/.test(ratio[2])) {
    return `${ratio[1].replace(/^0+(?=\d)/, '')}:${ratio[2].replace(/^0+(?=\d)/, '')}`
  }
  const tier = size.match(/^([124])K$/i)
  if (tier) return `${tier[1].toUpperCase()}K`
  throw new Error('Nano Banana 尺寸必须是宽x高、宽:高或 1K/2K/4K')
}

export function modelQualityOptions(value: unknown): readonly ImageQuality[] {
  return QUALITY_OPTIONS[String(value || '').trim().toLocaleLowerCase()] || []
}
