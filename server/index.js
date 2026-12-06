import { fileURLToPath } from 'node:url'
import * as http from 'node:http'
import { createApp } from './app.js'
import { bootstrapAdmin, openStore } from './store.js'

const port = Number(process.env.PORT || 8765)
const proxy = process.env.STUDIO_PROVIDER_PROXY?.trim()
if (proxy) {
  if (!['http:', 'https:'].includes(new URL(proxy).protocol)) throw new Error('STUDIO_PROVIDER_PROXY 需要 HTTP(S) 代理地址')
  if (!http.setGlobalProxyFromEnv) throw new Error('供应商代理需要 Node.js 24.14 或更新版本')
  const noProxy = ['localhost','127.0.0.1','::1','[::1]',process.env.no_proxy || process.env.NO_PROXY].filter(Boolean).join(',')
  http.setGlobalProxyFromEnv({ HTTP_PROXY: proxy, HTTPS_PROXY: proxy, NO_PROXY: noProxy })
}
const store = openStore(process.env.STUDIO_DATA_DIR || fileURLToPath(new URL('../.studio-data', import.meta.url)))
await bootstrapAdmin(store.db, process.env.STUDIO_ADMIN_USERNAME, process.env.STUDIO_ADMIN_PASSWORD)
const app = createApp(store, {
  publicOrigin: process.env.STUDIO_PUBLIC_ORIGIN || 'http://127.0.0.1:' + port,
  assets: fileURLToPath(new URL('../skills/klong-image/assets/prompt-studio', import.meta.url))
})
app.listen(port, process.env.STUDIO_HOST || '127.0.0.1', () => console.log('图绘工作台已监听端口', port))
