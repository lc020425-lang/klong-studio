<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, ref } from 'vue'
import { accountRequest, setAccount, type Account, type PlatformModels } from '../platform'
import PlatformProviderForm from './PlatformProviderForm.vue'
const Studio = defineAsyncComponent(() => import('../App.vue'))
const user = ref<Account | null>(null)
const busy = ref(false)
const loading = ref(true)
const error = ref('')
const username = ref('')
const password = ref('')
const panel = ref<HTMLDialogElement>()
const provider = ref<{ base: string; configured: boolean; models: PlatformModels } | null>(null)
type Member = { id: string; username: string; enabled: number | boolean; admin: number; daily_limit: number }
const members = ref<Member[]>([])
const draft = ref({ username: '', password: '', dailyLimit: 50 })
const tab = ref<'provider' | 'members'>('provider')
const message = ref('')
const remaining = computed(() => Math.max(0, (user.value?.dailyLimit || 0) - (user.value?.used || 0)))

function identify(value: Account) { setAccount(value); user.value = value }
async function perform(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''; message.value = ''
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
  error.value = ''; message.value = ''
  provider.value = null
  await nextTick()
  panel.value?.showModal()
  await perform(async () => {
    identify(await accountRequest('session'))
    if (!user.value?.admin) return
    const [p, list] = await Promise.all([accountRequest('admin/provider'), accountRequest('admin/users')])
    provider.value = p
    members.value = list
  })
}
const createMember = () => perform(async () => {
  await accountRequest('admin/users','POST',draft.value)
  draft.value = { username: '', password: '', dailyLimit: 50 }
  members.value = await accountRequest('admin/users')
  message.value = '账号已创建'
})
const saveMember = (m: Member) => perform(async () => {
  await accountRequest('admin/users/' + m.id,'PATCH',{ dailyLimit: m.daily_limit, enabled: Boolean(m.enabled) })
  message.value = m.username + ' 已保存'
})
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
    <Studio @open-account="openAccount" />
    <dialog ref="panel" class="account-panel" aria-labelledby="account-name" @close="provider = null; draft.password = ''; error = ''; message = ''">
      <header><div><h2 id="account-name">{{ user.username }}</h2><small>今日可用 {{ remaining }} / {{ user.dailyLimit }} 次</small></div>
        <button type="button" class="ka-btn" @click="panel?.close()">关闭</button></header>
      <template v-if="user.admin">
        <nav aria-label="管理设置">
          <button v-for="item in (['provider','members'] as const)" :key="item" :aria-pressed="tab === item" type="button"
            class="ka-btn" @click="tab = item; error = ''; message = ''">{{ item === 'provider' ? '平台供应商' : '成员与额度' }}</button>
        </nav>
        <PlatformProviderForm v-if="provider" v-show="tab === 'provider'" :initial="provider" />
        <p v-else-if="tab === 'provider' && busy" role="status">正在读取供应商配置…</p>
        <template v-if="tab === 'members'">
          <form @submit.prevent="createMember">
            <h3>添加成员</h3>
            <label>账号<input v-model="draft.username" class="ka-input" required autocomplete="off" /></label>
            <label>初始密码<input v-model="draft.password" class="ka-input" type="password" minlength="8" required autocomplete="new-password" /></label>
            <label>每日额度<input v-model.number="draft.dailyLimit" class="ka-input" type="number" min="0" required /></label>
            <button class="ka-btn primary" :disabled="busy">创建账号</button>
          </form>
          <h3>已有成员</h3>
          <form v-for="m in members" :key="m.id" class="account-member" @submit.prevent="saveMember(m)">
            <strong>{{ m.username }}</strong>
            <label>每日额度<input v-model.number="m.daily_limit" type="number" min="0" class="ka-input" required /></label>
            <label><input v-model="m.enabled" type="checkbox" :true-value="1" :false-value="0" :disabled="Boolean(m.admin)" />启用</label>
            <button class="ka-btn" :disabled="busy">保存</button>
          </form>
        </template>
      </template>
      <p v-if="error" role="alert">{{ error }}</p><p v-if="message" role="status">{{ message }}</p>
      <footer><button type="button" class="ka-btn" :disabled="busy" @click="logout">退出登录</button></footer>
    </dialog>
  </template>
</template>

<style scoped>
.account-entry { min-height: 100dvh; display: grid; place-items: center; padding: 24px; background: var(--st-bg); }
.account-panel fieldset { display: grid; gap: 16px; margin: 0; padding: 0; border: 0; min-width: 0; }
.account-login, .account-panel form { display: grid; gap: 16px; }
.account-login { max-width: 360px; width: 100%; }
.account-login h1 { margin: 0 0 12px; font-size: 28px; letter-spacing: -.03em; }
.account-login label, .account-panel label { display: grid; gap: 6px; font-size: 13px; color: var(--st-text-2); }
.account-login .ka-btn { margin-top: 8px; min-height: 42px; }
.account-panel { margin: auto; width: min(480px, calc(100vw - 32px)); max-height: 86dvh; overflow: auto; border: 1px solid var(--st-border);
  border-radius: 16px; background: var(--st-card); color: var(--st-text); padding: 24px; }
.account-panel::backdrop { background: var(--st-backdrop); }
.account-panel header, .account-panel nav, .account-panel footer { display: flex; align-items: center; gap: 8px; }
.account-panel header { justify-content: space-between; }
.account-panel nav, .account-panel footer { margin-top: 20px; }
.account-panel nav { margin-bottom: 18px; }
.account-panel [aria-pressed="true"] { background: var(--st-cta); color: var(--st-cta-fg); }
.account-panel h2, .account-panel h3 { margin: 0; }
.account-panel h3 { font-size: 15px; margin-top: 14px; }
.account-panel small { color: var(--st-text-2); }
.account-member { padding: 12px 0; border-bottom: 1px solid var(--st-border); }
.account-member label:has([type="checkbox"]) { display: flex; align-items: center; }
[role="alert"] { color: var(--st-danger); }
</style>
