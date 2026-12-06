<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, ref } from 'vue'
import { accountRequest, setAccount, type Account } from '../platform'
const AdminConsole = defineAsyncComponent(() => import('./AdminConsole.vue'))
const Studio = defineAsyncComponent(() => import('../App.vue'))
const user = ref<Account | null>(null)
const busy = ref(false)
const loading = ref(true)
const error = ref('')
const username = ref('')
const password = ref('')
const panel = ref<HTMLDialogElement>()
const studio = ref<{ refreshPlatformConnections: () => Promise<void> }>()
const adminVisible = ref(location.hash.startsWith('#/admin'))
window.addEventListener('hashchange', () => { adminVisible.value = location.hash.startsWith('#/admin') })
const remaining = computed(() => Math.max(0, (user.value?.dailyLimit || 0) - (user.value?.used || 0)))

function identify(value: Account) { setAccount(value); user.value = value }
async function perform(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await action() } catch (e: any) { error.value = e.message }
  finally { busy.value = false }
}
onMounted(async () => {
  document.title = '图绘工作台'
  try { identify(await accountRequest('session')) } catch (e: any) {
    if (e.status !== 401) error.value = '暂时无法连接账号服务，请稍后重试。'
  } finally { loading.value = false }
})
const login = () => perform(async () => {
  identify(await accountRequest('login', 'POST', { username: username.value.trim(), password: password.value }))
  password.value = ''
  localStorage.setItem('tuhui-account-change', crypto.randomUUID())
})
const signingOut = ref(false)
const logout = () => perform(async () => {
  await accountRequest('logout', 'POST')
  signingOut.value = true
  localStorage.setItem('tuhui-account-change', crypto.randomUUID())
  location.reload()
})
window.addEventListener('storage', event => {
  if (event.key === 'tuhui-account-change') location.reload()
})
async function openAccount() {
  error.value = ''
  if (user.value?.admin) { location.hash = '/admin/providers'; return }
  await nextTick()
  panel.value?.showModal()
  await perform(async () => { identify(await accountRequest('session')) })
}
async function syncProviders() {
  identify(await accountRequest('session'))
  await studio.value?.refreshPlatformConnections()
}
</script>

<template>
  <main v-if="signingOut" class="account-entry" role="status">正在退出…</main>
  <main v-else-if="!user" class="account-entry">
    <form class="account-login" @submit.prevent="login">
      <img src="/logo.png" alt="" width="44" height="44" />
      <h1>登录图绘工作台</h1>
      <label>账号<input v-model="username" class="ka-input" autocomplete="username" required maxlength="64" /></label>
      <label>密码<input v-model="password" class="ka-input" type="password" autocomplete="current-password" required /></label>
      <p v-if="error" role="alert">{{ error }}</p>
      <button class="ka-btn primary" :disabled="busy || loading">{{ busy ? '正在登录…' : '登录' }}</button>
    </form>
  </main>
  <template v-else>
    <Studio ref="studio" v-show="!(user.admin && adminVisible)" @open-account="openAccount" />
    <AdminConsole v-if="user.admin && adminVisible" :username="user.username" @logout="logout"
      @providers-changed="syncProviders().catch(e => { error = e.message })" />
    <p v-if="user.admin && error" role="alert">{{ error }}</p>
    <dialog v-if="!user.admin" ref="panel" class="account-panel" aria-labelledby="account-name">
      <header><div><h2 id="account-name">{{ user.username }}</h2><small>今日可用 {{ remaining }} / {{ user.dailyLimit }} 次</small></div>
        <button type="button" class="ka-btn" @click="panel?.close()">关闭</button></header>
      <p v-if="error" role="alert">{{ error }}</p>
      <footer><button type="button" class="ka-btn" :disabled="busy" @click="logout">退出登录</button></footer>
    </dialog>
  </template>
</template>

<style scoped>
.account-entry { min-height: 100dvh; display: grid; place-items: center; padding: 24px; background: var(--st-bg); }
.account-login { display: grid; gap: 16px; }
.account-login { max-width: 360px; width: 100%; }
.account-login h1 { margin: 0 0 12px; font-size: 28px; letter-spacing: -.03em; }
.account-login label { display: grid; gap: 6px; font-size: 13px; color: var(--st-text-2); }
.account-login .ka-btn { margin-top: 8px; min-height: 42px; }
.account-panel { margin: auto; width: min(480px, calc(100vw - 32px)); max-height: 86dvh; overflow: auto; border: 1px solid var(--st-border);
  border-radius: 16px; background: var(--st-card); color: var(--st-text); padding: 24px; }
.account-panel::backdrop { background: var(--st-backdrop); }
.account-panel header, .account-panel footer { display: flex; margin-top: 16px; }
.account-panel header { display: flex; align-items: center; justify-content: space-between; }
.account-panel h2 { margin: 0; }
.account-panel small { color: var(--st-text-2); }
[role="alert"] { color: var(--st-danger); }
</style>
