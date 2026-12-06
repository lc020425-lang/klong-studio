import { partitionModels } from './imageModels'

export const DEFAULT_BASE_URL = 'https://api.klong.lat'

export function cleanBaseUrl(value: unknown) {
  const raw = String(value || DEFAULT_BASE_URL).trim().replace(/\/+$/, '')
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error('API 地址格式不正确')
  }
  const localHttp = parsed.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname)
  if (parsed.protocol !== 'https:' && !localHttp) throw new Error('API 地址必须使用 HTTPS；本机 localhost 可使用 HTTP')
  if (parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error('API 地址不能包含账号、查询参数或片段')
  return raw.replace(/\/v1$/i, '')
}

export function apiUrl(baseUrl: unknown, path: string) {
  if (!path.startsWith('/')) throw new Error('API endpoint path must start with /')
  return `${cleanBaseUrl(baseUrl)}${path}`
}

export async function responseError(response: Response) {
  const bytes = new Uint8Array(await response.arrayBuffer())
  const contentType = response.headers.get('Content-Type') || ''
  const charset = contentType.match(/charset\s*=\s*["']?([^;\s"']+)/i)?.[1] || ''
  const encodings = Array.from(new Set([charset, 'utf-8', 'gb18030'].filter(Boolean)))
  let text = ''
  for (const encoding of encodings) {
    try {
      text = new TextDecoder(encoding, { fatal: true }).decode(bytes)
      break
    } catch {}
  }
  if (!text) text = new TextDecoder('utf-8').decode(bytes)
  const body = (() => {
    try { return JSON.parse(text) } catch { return null }
  })()
  const message = body?.error?.message || body?.error || body?.message || `HTTP ${response.status}`
  return new Error(String(message === `HTTP ${response.status}` && text.trim() ? text.trim().slice(0, 1000) : message))
}

export async function fetchModelList(baseUrl: string, apiKey: string) {
  const response = await fetch(apiUrl(baseUrl, '/v1/models'), {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    credentials: 'omit', signal: AbortSignal.timeout(20_000),
  })
  if (!response.ok) {
    const error = await responseError(response)
    const detail = error.message.split(apiKey).join('[已隐藏]')
    throw new Error(detail.startsWith('HTTP ') ? detail : 'HTTP ' + response.status + ' · ' + detail)
  }
  const data = await response.json()
  const raw = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : null
  if (!raw) throw new Error('模型接口响应中没有模型数组')
  return partitionModels(raw)
}
