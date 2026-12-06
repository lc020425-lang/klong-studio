<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { Icon } from '@iconify/vue'
import { accountRequest, type ProviderSettings, type Member } from '../platform'
import PlatformProviderForm from './PlatformProviderForm.vue'

defineProps<{ username: string }>()
const emit = defineEmits<{ logout: []; 'providers-changed': [] }>()
type Section = 'providers' | 'members'
type Editor =
  | { type: 'provider'; item: ProviderSettings }
  | { type: 'member'; item: Member | null }
  | { type: 'password'; item: Member }
  | { type: 'delete'; section: Section; id: number | string; name: string }
const sectionFromUrl = (): Section => location.hash === '#/admin/members' ? 'members' : 'providers'
const section = ref<Section>(sectionFromUrl())
const providers = ref<ProviderSettings[]>([])
const members = ref<Member[]>([])
const query = ref('')
const status = ref('all')
const loading = ref(true)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const sheet = ref<HTMLDialogElement>()
const editor = ref<Editor | null>(null)
const form = ref({ username: '', password: '', dailyLimit: 50, enabled: true })
const providerMode = computed(() => section.value === 'providers')
const title = computed(() => providerMode.value ? '供应商管理' : '成员管理')
const sectionCount = computed(() => providerMode.value ? providers.value.length : members.value.length)
const matches = (text: string, enabled: number | boolean) =>
  text.toLowerCase().includes(query.value.trim().toLowerCase()) && (status.value === 'all' || Boolean(enabled) === (status.value === 'on'))
const filteredProviders = computed(() => providers.value.filter(p => matches(p.name + ' ' + p.base, p.enabled)))
const filteredMembers = computed(() => members.value.filter(m => matches(m.username, m.enabled)))
const resultCount = computed(() => providerMode.value ? filteredProviders.value.length : filteredMembers.value.length)
const drawerTitle = computed(() => {
  const e = editor.value
  if (!e) return ''
  if (e.type === 'provider') return e.item.id ? '编辑供应商' : '添加供应商'
  if (e.type === 'member') return e.item ? '编辑成员' : '添加成员'
  if (e.type === 'password') return '重置密码'
  return e.section === 'providers' ? '删除供应商' : '删除成员'
})
function onHashChange() {
  section.value = sectionFromUrl()
  query.value = ''; status.value = 'all'; notice.value = ''; error.value = ''
  sheet.value?.close()
}
async function refresh() {
  const [ps, ms] = await Promise.all([accountRequest('admin/providers'), accountRequest('admin/users')])
  providers.value = ps; members.value = ms
}
async function load() {
  loading.value = true; error.value = ''
  try { await refresh() } catch (e: any) { error.value = e.message } finally { loading.value = false }
}
onMounted(() => { void load(); window.addEventListener('hashchange', onHashChange) })
onUnmounted(() => window.removeEventListener('hashchange', onHashChange))
async function openEditor(e: Editor) {
  notice.value = ''; error.value = ''
  const member = e.type === 'member' ? e.item : null
  form.value = { username: member?.username || '', password: '', dailyLimit: member?.daily_limit ?? 50, enabled: member ? Boolean(member.enabled) : true }
  editor.value = e
  await nextTick()
  sheet.value?.showModal()
}
function add() {
  if (providerMode.value) {
    void openEditor({ type: 'provider', item: { id: 0, name: '', base: '', enabled: true, configured: false, models: { image: [], video: [], chat: [] } } })
  } else void openEditor({ type: 'member', item: null })
}
async function providerSaved() {
  sheet.value?.close()
  emit('providers-changed')
  await load()
  notice.value = '供应商已保存'
}
async function apply(action: () => Promise<unknown>, text: string, sourceChange = false) {
  if (busy.value) return
  busy.value = true; error.value = ''; notice.value = ''
  try {
    await action()
    sheet.value?.close()
    if (sourceChange) emit('providers-changed')
    await refresh()
    notice.value = text
  } catch (e: any) { error.value = e.message } finally { busy.value = false }
}
async function submit() {
  const e = editor.value
  if (!e || e.type === 'provider') return
  if (e.type === 'delete') {
    const endpoint = e.section === 'providers' ? 'admin/providers/' : 'admin/users/'
    await apply(() => accountRequest(endpoint + e.id, 'DELETE'), '已删除 ' + e.name, e.section === 'providers')
  } else if (e.type === 'password') {
    await apply(() => accountRequest('admin/users/' + e.item.id + '/password','POST',{ password: form.value.password }), '密码已重置，原登录会话已退出')
  } else if (e.item) {
    const id = e.item.id
    await apply(() => accountRequest('admin/users/' + id,'PATCH',{ enabled: form.value.enabled, dailyLimit: form.value.dailyLimit }), '成员设置已保存')
  } else {
    await apply(() => accountRequest('admin/users','POST',form.value), '成员已创建')
  }
}
function toggleProvider(p: ProviderSettings) {
  void apply(() => accountRequest('admin/providers/'+p.id,'PATCH',{enabled: !p.enabled}), (p.enabled ? '已停用 ' : '已启用 ') + p.name, true)
}
const dateLabel = (v: number | null) => v ? new Intl.DateTimeFormat('zh-CN', {year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(v) : '暂无记录'
</script>
<template>
  <div class="admin-console">
    <aside class="admin-side">
      <div class="admin-brand"><img src="/logo.png" width="32" height="32" alt="" /><strong>图绘管理后台</strong></div>
      <nav aria-label="后台导航">
        <a href="#/admin/providers" :aria-current="providerMode ? 'page' : undefined"><Icon icon="lucide:layers" />供应商管理</a>
        <a href="#/admin/members" :aria-current="!providerMode ? 'page' : undefined"><Icon icon="lucide:users" />成员管理</a>
      </nav>
      <div class="side-account"><strong>{{ username }}</strong><small>管理员</small><button type="button" @click="$emit('logout')">退出登录</button></div>
    </aside>
    <main class="admin-main">
      <div class="admin-top"><span>管理后台 <i>/</i> {{ title }}</span><a href="#">返回工作台 <Icon icon="lucide:chevron-right" aria-hidden="true" /></a></div>
      <div class="admin-body">
        <header class="admin-title"><div><h1>{{ title }}</h1><p>{{ providerMode ? '管理模型供应商、连接密钥与开放模型。' : '管理成员的访问权限、登录凭据与每日额度。' }}</p></div>
          <button class="ka-btn primary" :disabled="loading || busy" @click="add"><Icon icon="lucide:plus" />{{ providerMode ? '添加供应商' : '添加成员' }}</button>
        </header>
        <div class="admin-toolbar">
          <label class="admin-search"><Icon icon="lucide:search" /><input v-model="query" type="search" :aria-label="providerMode ? '搜索供应商' : '搜索成员'" :placeholder="providerMode ? '搜索名称或地址' : '搜索成员账号'" /></label>
          <select v-model="status" class="ka-input" aria-label="筛选启用状态"><option value="all">全部状态</option><option value="on">已启用</option><option value="off">已停用</option></select>
          <small>{{ query || status !== 'all' ? resultCount + ' / ' : '' }}{{ sectionCount }} {{ providerMode ? '家供应商' : '位成员' }}</small>
        </div>
        <p v-if="notice" role="status">{{ notice }}</p>
        <p v-if="error && !editor" role="alert">{{ error }} <button type="button" class="ka-btn sm" @click="load">重新加载</button></p>
        <div class="admin-table-wrap">
          <table v-if="providerMode" aria-label="供应商列表"><thead><tr><th>供应商</th><th>开放模型</th><th>状态</th><th>操作</th></tr></thead>
            <tbody><tr v-for="p in filteredProviders" :key="p.id">
              <td data-label="供应商"><strong>{{ p.name }}</strong><small>{{ p.base }}</small></td>
              <td data-label="开放模型"><div class="model-counts"><span>图片 <b>{{ p.models.image.length }}</b></span><span>视频 <b>{{ p.models.video.length }}</b></span><span>对话 <b>{{ p.models.chat.length }}</b></span></div></td>
              <td data-label="状态"><span class="admin-status" :class="{on:p.enabled}">{{ p.enabled ? '已启用' : '已停用' }}</span></td>
              <td><div class="row-actions"><button @click="openEditor({type:'provider',item:p})">编辑</button><button :disabled="busy" @click="toggleProvider(p)">{{ p.enabled ? '停用' : '启用' }}</button><button class="danger-link" @click="openEditor({type:'delete',section:'providers',id:p.id,name:p.name})">删除</button></div></td>
            </tr></tbody>
          </table>
          <table v-else aria-label="成员列表"><thead><tr><th>成员账号</th><th>今日用量 / 额度</th><th>最近登录</th><th>状态</th><th>操作</th></tr></thead>
            <tbody><tr v-for="m in filteredMembers" :key="m.id">
              <td data-label="成员账号"><strong>{{ m.username }}</strong><small>{{ m.admin ? '管理员' : m.imported ? '迁移成员' : '普通成员' }}</small></td>
              <td data-label="今日用量 / 额度"><b>{{ m.used }}</b> / {{ m.daily_limit }}</td><td data-label="最近登录">{{ dateLabel(m.last_login) }}</td>
              <td data-label="状态"><span class="admin-status" :class="{on:m.enabled}">{{ m.enabled ? '已启用' : '已停用' }}</span></td>
              <td><div class="row-actions"><button @click="openEditor({type:'member',item:m})">编辑</button>
                <template v-if="!m.admin"><button @click="openEditor({type:'password',item:m})">重置密码</button><button class="danger-link" @click="openEditor({type:'delete',section:'members',id:m.id,name:m.username})">删除</button></template></div></td>
            </tr></tbody>
          </table>
          <div v-if="loading || !resultCount" class="admin-empty">{{ loading ? '正在加载…' : sectionCount ? '没有符合条件的结果' : (providerMode ? '添加第一家供应商，即可配置模型。' : '尚无成员') }}</div>
        </div>
      </div>
    </main>
    <dialog ref="sheet" class="admin-editor" aria-labelledby="admin-editor-title" @close="editor=null; form.password=''">
      <template v-if="editor"><header><h2 id="admin-editor-title">{{ drawerTitle }}</h2><button type="button" class="ka-btn sm" @click="sheet?.close()">关闭</button></header>
        <PlatformProviderForm v-if="editor.type==='provider'" :initial="editor.item" @saved="providerSaved" @cancel="sheet?.close()" />
        <form v-else class="admin-form" @submit.prevent="submit">
          <template v-if="editor.type==='delete'">
            <p>确定删除 <strong>{{ editor.name }}</strong>？</p>
            <p class="muted">{{ editor.section==='members' ? '账号、会话与服务端用量记录将被删除，此操作无法撤销。' : '成员将无法再通过这条连接生成或查询视频。此操作无法撤销。' }}</p>
          </template>
          <template v-else-if="editor.type==='password'">
            <p>{{ editor.item.username }}</p><label>新密码<input v-model="form.password" class="ka-input" type="password" autocomplete="new-password" required minlength="8" /></label>
            <small>保存后，该成员需要用新密码重新登录。</small>
          </template>
          <template v-else-if="editor.type==='member'">
            <label>成员账号<input v-model="form.username" class="ka-input" :readonly="!!editor.item" maxlength="64" required /></label>
            <label v-if="!editor.item">初始密码<input v-model="form.password" class="ka-input" type="password" autocomplete="new-password" required minlength="8" /></label>
            <label>每日额度<input v-model.number="form.dailyLimit" class="ka-input" type="number" min="0" max="2147483647" required /></label>
            <label v-if="editor.item" class="inline-toggle"><input v-model="form.enabled" type="checkbox" :disabled="!!editor.item.admin" />启用账号</label>
            <small v-if="editor.item">今日已用 {{ editor.item.used }} 次 · 最近登录 {{ dateLabel(editor.item.last_login) }}</small>
          </template>
          <p v-if="error" role="alert">{{ error }}</p>
          <footer><button type="button" class="ka-btn" @click="sheet?.close()">取消</button><button class="ka-btn" :class="editor.type==='delete'?'danger':'primary'" :disabled="busy">{{ editor.type==='delete' ? '确认删除' : editor.type==='member' && !editor.item ? '创建账号' : '保存' }}</button></footer>
        </form>
      </template>
    </dialog>
  </div>
</template>

<style scoped>
.admin-console { display:grid;grid-template-columns:205px minmax(0,1fr);height:100dvh;background:var(--st-bg);color:var(--st-text);font-variant-numeric:tabular-nums;font-size:14px; }
.admin-side { background:var(--st-sidebar);border-right:1px solid var(--st-border);display:flex;flex-direction:column;min-height:0;padding:24px 14px; }
.admin-brand,.admin-side nav a,.admin-top,.admin-toolbar,.admin-search,.admin-title,.admin-editor header,.admin-form footer,.model-counts,.row-actions {display:flex;align-items:center;gap:10px}
.admin-brand {padding:0 7px 28px;font-size:17px;letter-spacing:-.025em}
.admin-side nav {display:grid;gap:5px}.admin-side nav a {padding:11px 13px;color:var(--st-text-2);border-radius:8px;text-decoration:none}
.admin-side nav a[aria-current=page] {background:var(--st-active-soft);color:var(--st-text);font-weight:650}
.admin-side nav svg,.admin-title svg,.admin-search svg {width:16px;height:16px}
.side-account {margin-top:auto;padding:16px 10px 0;border-top:1px solid var(--st-border);display:grid;gap:4px}
.side-account button,.row-actions button {padding:4px 0;text-align:left;border:0;background:none;cursor:pointer;color:var(--st-text-2);font:inherit}
.side-account button {font-size:12px;margin-top:4px}
.admin-main {overflow:auto;min-width:0}.admin-top {justify-content:space-between;padding:17px clamp(18px,4vw,58px);border-bottom:1px solid var(--st-border);font-size:13px;color:var(--st-text-2)}
.admin-top i {font-style:normal;color:var(--st-text-3);margin:0 6px}.admin-top a {color:inherit;text-decoration:none}
.admin-body {max-width:1440px;margin:0 auto;padding:clamp(26px,5vw,62px) clamp(18px,4vw,58px)}
.admin-title {justify-content:space-between;gap:16px;margin-bottom:30px}.admin-title h1 {margin:0;font-size:clamp(25px,2.3vw,34px);letter-spacing:-.035em}.admin-title p {margin:7px 0 0;color:var(--st-text-2);font-size:14px}
.admin-toolbar {gap:9px;margin-bottom:16px;flex-wrap:wrap}.admin-toolbar small {margin-left:auto}.admin-toolbar select {width:auto}
.admin-search {border:1px solid var(--st-border-strong);border-radius:9px;padding:0 10px;background:var(--st-inset);color:var(--st-text-3)}
.admin-search input {width:clamp(120px,18vw,235px);height:36px;border:0;outline:0;background:transparent;color:var(--st-text);font:inherit}.admin-search:focus-within {outline:2px solid var(--st-text-2)}
.admin-table-wrap {overflow-x:auto;border:1px solid var(--st-border);border-radius:12px;background:var(--st-card)}
table {width:100%;border-collapse:collapse;text-align:left}th,td {padding:16px;white-space:nowrap;border-bottom:1px solid var(--st-border);font-size:13px}th {background:var(--st-inset);color:var(--st-text-2);font-weight:550;padding-block:11px}
td strong {font-size:14px}td small {display:block;margin-top:4px;max-width:320px;white-space:normal;overflow-wrap:anywhere}tbody tr:last-child td {border:0}
.model-counts {gap:12px;color:var(--st-text-2)}b {font-weight:600;color:var(--st-text)}.admin-status {display:inline-flex;align-items:center;gap:6px}.admin-status:before {content:'';width:7px;height:7px;border-radius:50%;background:var(--st-text-3)}.admin-status.on:before {background:var(--st-ok)}
.row-actions {gap:14px}.row-actions button:hover,.side-account button:hover,.admin-top a:hover{text-decoration:underline}.row-actions .danger-link,[role=alert]{color:var(--st-danger)}[role=status]{color:var(--st-ok)}
.admin-empty {padding:40px 16px;text-align:center}.admin-console small,.muted,.admin-empty {color:var(--st-text-2)}
.admin-editor {margin:auto;width:min(520px,calc(100vw - 28px));max-height:85dvh;overflow:auto;padding:24px;border:1px solid var(--st-border-strong);border-radius:14px;background:var(--st-card);color:var(--st-text)}
.admin-editor::backdrop {background:var(--st-backdrop)}.admin-editor header {justify-content:space-between;margin-bottom:20px}.admin-editor h2 {margin:0;font-size:20px}
.admin-form,.admin-form label {display:grid;gap:8px}.admin-form {gap:16px}.admin-form p {margin:0}.admin-form .inline-toggle {display:flex;align-items:center}.admin-form footer {justify-content:flex-end;margin-top:5px}.ka-btn.danger {color:var(--st-danger);border-color:var(--st-danger-border);background:var(--st-danger-soft)}
@media(max-width:760px){.admin-console {display:flex;flex-direction:column}.admin-side {padding:10px 16px;flex-direction:row;align-items:center;gap:10px;border:0;border-bottom:1px solid var(--st-border)}.admin-brand {font-size:14px;padding:0}.admin-brand img {width:24px;height:24px}.admin-side nav {display:flex;margin-left:auto}.admin-side nav a {padding:8px 5px;font-size:12px}.admin-side nav svg,.side-account strong,.side-account small {display:none}.side-account {margin:0;padding:0;border:0}.side-account button {margin:0}.admin-body {padding-top:25px}.admin-title {align-items:flex-start}.admin-title p {font-size:12px}.admin-main {flex:1}.row-actions {gap:10px}th,td {padding:12px}.admin-editor {padding:18px}}

.admin-top a {display:inline-flex;align-items:center;gap:4px}.admin-top a svg {width:14px;height:14px}
@media(max-width:640px){
  .admin-table-wrap {overflow:visible}
  .admin-table-wrap table,.admin-table-wrap tbody {display:block}
  .admin-table-wrap thead {position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
  .admin-table-wrap tr {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px 16px;padding:16px;border-bottom:1px solid var(--st-border)}
  .admin-table-wrap tr:last-child {border-bottom:0}
  .admin-table-wrap td {padding:0;border:0;white-space:normal}
  .admin-table-wrap td:first-child {grid-column:1;grid-row:1}
  .admin-table-wrap td[data-label="状态"] {grid-column:2;grid-row:1;text-align:right}
  .admin-table-wrap td[data-label="开放模型"],.admin-table-wrap td[data-label="今日用量 / 额度"],.admin-table-wrap td[data-label="最近登录"] {grid-column:1/-1;display:flex;align-items:center;gap:5px}
  .admin-table-wrap td[data-label="开放模型"]::before,.admin-table-wrap td[data-label="今日用量 / 额度"]::before,.admin-table-wrap td[data-label="最近登录"]::before {content:attr(data-label);margin-right:8px;color:var(--st-text-2);font-size:12px}
  .admin-table-wrap td:last-child {grid-column:1/-1}
  .row-actions {gap:18px;border-top:1px solid var(--st-border);padding-top:7px}
}
</style>
