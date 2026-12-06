export type ImageResolution = 'auto' | '1K' | '2K' | '4K'
export type ImageRatio =
  | 'auto'
  | '1:1'
  | '16:9'
  | '9:16'
  | '4:3'
  | '3:4'
  | '3:2'
  | '2:3'
  | '21:9'
  | '5:4'
  | '4:5'
  | '3:1'
  | '1:3'

export type ImageSizePreset = {
  value: string
  ratio: ImageRatio
  resolution: ImageResolution
  width?: number
  height?: number
  limited?: boolean
}

export const MAX_IMAGE_EDGE = 3840
export const MAX_IMAGE_PIXELS = 8_294_400

const OFFICIAL_IMAGE_SIZE_MATRIX: Record<Exclude<ImageRatio, 'auto'>, Record<Exclude<ImageResolution, 'auto'>, readonly [number, number]>> = {
  '1:1': { '1K': [1024, 1024], '2K': [2048, 2048], '4K': [2880, 2880] },
  '16:9': { '1K': [1280, 720], '2K': [2048, 1152], '4K': [3840, 2160] },
  '9:16': { '1K': [720, 1280], '2K': [1152, 2048], '4K': [2160, 3840] },
  '4:3': { '1K': [1024, 768], '2K': [2048, 1536], '4K': [3312, 2480] },
  '3:4': { '1K': [768, 1024], '2K': [1536, 2048], '4K': [2480, 3312] },
  '3:2': { '1K': [1152, 768], '2K': [2304, 1536], '4K': [3520, 2352] },
  '2:3': { '1K': [768, 1152], '2K': [1536, 2304], '4K': [2352, 3520] },
  '21:9': { '1K': [1344, 576], '2K': [2688, 1152], '4K': [3840, 1648] },
  '5:4': { '1K': [1152, 928], '2K': [2048, 1632], '4K': [3200, 2560] },
  '4:5': { '1K': [928, 1152], '2K': [1632, 2048], '4K': [2560, 3200] },
  '3:1': { '1K': [1536, 512], '2K': [3072, 1024], '4K': [3840, 1280] },
  '1:3': { '1K': [512, 1536], '2K': [1024, 3072], '4K': [1280, 3840] },
}

const GEMINI_BASE_IMAGE_SIZES: Record<Exclude<ImageRatio, 'auto'>, readonly [number, number]> = {
  '1:1': [1024, 1024],
  '16:9': [1376, 768],
  '9:16': [768, 1376],
  '4:3': [1200, 896],
  '3:4': [896, 1200],
  '3:2': [1264, 848],
  '2:3': [848, 1264],
  '21:9': [1584, 672],
  '5:4': [1152, 928],
  '4:5': [928, 1152],
  '3:1': [1536, 512],
  '1:3': [512, 1536],
}

const RESOLUTION_MULTIPLIERS: Record<Exclude<ImageResolution, 'auto'>, number> = {
  '1K': 1,
  '2K': 2,
  '4K': 4,
}

export const IMAGE_RATIOS: ImageRatio[] = [
  'auto',
  '1:1',
  '16:9',
  '9:16',
  '4:3',
  '3:4',
  '3:2',
  '2:3',
  '21:9',
  '5:4',
  '4:5',
  '3:1',
  '1:3',
]
export const IMAGE_RESOLUTIONS: ImageResolution[] = ['auto', '1K', '2K', '4K']

export function constrainImageDimensions(width: number, height: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Image dimensions must be positive numbers')
  }
  const scale = Math.min(
    1,
    MAX_IMAGE_EDGE / Math.max(width, height),
    Math.sqrt(MAX_IMAGE_PIXELS / (width * height)),
  )
  const constrainedWidth = Math.max(1, Math.floor(width * scale))
  const constrainedHeight = Math.max(1, Math.floor(height * scale))
  return {
    width: constrainedWidth,
    height: constrainedHeight,
    limited: scale < 1,
  }
}

export function constrainImageSizeValue(value: string): string {
  const normalized = String(value || '').trim()
  if (!normalized || normalized === 'auto') return ''
  const match = normalized.match(/^(\d+)\s*[xX×]\s*(\d+)$/)
  if (!match) return normalized
  const constrained = constrainImageDimensions(Number(match[1]), Number(match[2]))
  return `${constrained.width}x${constrained.height}`
}

export function imageSizeFor(ratio: ImageRatio, resolution: ImageResolution): ImageSizePreset {
  if (ratio === 'auto' || resolution === 'auto') {
    return { value: 'auto', ratio: 'auto', resolution: 'auto' }
  }
  const [targetWidth, targetHeight] = OFFICIAL_IMAGE_SIZE_MATRIX[ratio][resolution]
  const constrained = constrainImageDimensions(targetWidth, targetHeight)
  return {
    value: `${constrained.width}x${constrained.height}`,
    ratio,
    resolution,
    ...constrained,
  }
}

export const IMAGE_SIZE_PRESETS: ImageSizePreset[] = [
  imageSizeFor('auto', 'auto'),
  ...IMAGE_RATIOS.slice(1).flatMap((ratio) => (
    IMAGE_RESOLUTIONS.slice(1).map((resolution) => imageSizeFor(ratio, resolution))
  )),
]

export function imageSizePreset(value: string): ImageSizePreset {
  return IMAGE_SIZE_PRESETS.find((item) => item.value === value) || IMAGE_SIZE_PRESETS[0]
}

export function imageSizeLabel(value: string): string {
  if (!value || value === 'auto') return '自动尺寸'
  const selected = IMAGE_SIZE_PRESETS.find((item) => item.value === value)
  if (!selected) return value
  return `${selected.ratio} / ${selected.resolution} / ${selected.width}x${selected.height}${selected.limited ? ' (上限)' : ''}`
}

export function geminiImageSizePixels(ratio: ImageRatio, resolution: ImageResolution): string {
  if (ratio === 'auto' || resolution === 'auto') return ''
  const [width, height] = GEMINI_BASE_IMAGE_SIZES[ratio]
  const multiplier = RESOLUTION_MULTIPLIERS[resolution]
  return `${width * multiplier}x${height * multiplier}`
}
