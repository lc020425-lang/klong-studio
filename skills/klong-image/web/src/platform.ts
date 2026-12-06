export type PlatformModels = { image: string[]; video: string[]; chat: string[] }
export type PlatformSource = { id: number; name: string; models: PlatformModels }
export type ProviderSettings = PlatformSource & { base: string; enabled: boolean; configured: boolean }
export type Member = { id: string; username: string; admin: number; enabled: number; daily_limit: number; used: number; last_login: number | null; imported: number }
export type Account = {
  id: string; username: string; admin: boolean; dailyLimit: number; used: number
  provider: { configured: boolean; models: PlatformModels; sources?: PlatformSource[] }
}
export let account: Account | null = null
export const setAccount = (value: Account | null) => { account = value }
export const platformId = 'studio-platform'
export const platformBase = window.location.origin + '/api/platform/provider'
const providersBase = window.location.origin + '/api/platform/providers'
export const sourceId = (id: number) => id === 1 ? platformId : platformId + '-' + id
export const isPlatformId = (id: unknown) => typeof id === 'string' && /^studio-platform(?:-[1-9]\d*)?$/.test(id)
export const sourceBase = (id: number) => id === 1 ? platformBase : providersBase + '/' + id
export const isPlatformBase = (base: string) => base === platformBase || base.startsWith(providersBase + '/')
export function accountStorageKey(key: string) { return account ? key + ':' + account.id : key }

export async function accountRequest(path: string, method = 'GET', data?: unknown) {
  const response = await fetch('/api/platform/' + path, {
    method, credentials: 'same-origin', cache: 'no-store',
    headers: { ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(account ? { 'X-Studio-Account': account.id } : {}) },
    body: data === undefined ? undefined : JSON.stringify(data)
  })
  const json = await response.json().catch(() => null)
  if (!response.ok) {
    if (account && [401,409].includes(response.status) && (response.status === 401 || json?.error?.includes('切换'))) location.reload()
    throw Object.assign(new Error(json?.error || '无法连接平台服务'), { status: response.status })
  }
  return json
}

export async function connectionFetch(target: string, init: RequestInit) {
  if (!account || !(target.startsWith(platformBase + '/') || target.startsWith(providersBase + '/'))) return fetch(target, init)
  const headers = new Headers(init.headers)
  headers.delete('Authorization')
  headers.delete('x-goog-api-key')
  headers.set('X-Studio-Account', account.id)
  const response = await fetch(target, { ...init, headers, credentials: 'same-origin', redirect: 'error' })
  if (response.status === 401 || response.status === 409) location.reload()
  return response
}
