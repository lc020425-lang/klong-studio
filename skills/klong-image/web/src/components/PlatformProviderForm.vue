<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { classifyModelKind, isEmbeddingModel, type ModelKind } from '../imageModels'
import { accountRequest, type PlatformModels, type ProviderSettings } from '../platform'
import { fetchModelList } from '../providerModels'

type Choice = { row: string; id: string; kind: ModelKind; enabled: boolean; missing?: boolean }
type DiscoveredModel = { id: string; kind: ModelKind | 'embedding' | null }
const kinds = ['image', 'video', 'chat'] as const
const labels = { image: '图片', video: '视频', chat: '对话' }
const props = defineProps<{ initial: ProviderSettings }>()
const emit = defineEmits<{ saved: []; cancel: [] }>()
const name = ref(props.initial.name)
const enabled = ref(props.initial.enabled)
const endpoint = props.initial.id ? 'admin/providers/' + props.initial.id : 'admin/providers'
const base = ref(props.initial.base)
const key = ref('')
const savedChoices = () => kinds.flatMap(kind => props.initial.models[kind].filter(id => !isEmbeddingModel(id))
  .map(id => ({ row: kind + ':' + id, id, kind, enabled: true })))
const choices = ref<Choice[]>(savedChoices())
const embeddings = ref<string[]>([])
const filter = ref<ModelKind | 'all'>('all')
const query = ref('')
const pending = ref<'' | 'fetch' | 'save'>('')
const feedback = ref('')
const error = ref('')
const fetched = ref(false)
const canonicalBase = computed(() => base.value.trim().replace(/\/+$/, '').replace(/\/v1$/, ''))
const sameProvider = computed(() => props.initial.configured && canonicalBase.value === props.initial.base)
const visible = computed(() => choices.value.filter(c => (filter.value === 'all' || c.kind === filter.value)
  && c.id.toLowerCase().includes(query.value.trim().toLowerCase())))
const count = computed(() => choices.value.filter(c => c.enabled).length)
const visibleSelected = computed(() => visible.value.length > 0 && visible.value.every(c => c.enabled))
const totals = computed(() => {
  const counts = { image: 0, video: 0, chat: 0 }
  for (const c of choices.value) if (!c.missing) counts[c.kind]++
  return counts
})
const absentMedia = computed(() => (['image', 'video'] as const).filter(k => totals.value[k] === 0).map(k => labels[k]).join('和'))

watch([canonicalBase, key], () => {
  choices.value = sameProvider.value ? savedChoices() : []
  fetched.value = false
  embeddings.value = []
  feedback.value = ''; error.value = ''; query.value = ''; filter.value = 'all'
}, { flush: 'sync' })

async function discover(): Promise<{ models: DiscoveredModel[]; skipped: number }> {
  const address = base.value.trim()
  const token = key.value.trim()
  if (token) {
    try {
      const result = await fetchModelList(address, token)
      if (!result.all_models.length && !result.embedding_models.length) throw new Error('供应商没有返回工作台可用的模型，请检查密钥的模型权限')
      return { skipped: result.skipped, models: [
        ...result.image_models.map(id => ({ id, kind: 'image' as const })),
        ...result.video_models.map(id => ({ id, kind: 'video' as const })),
        ...result.chat_models.map(id => ({ id, kind: 'chat' as const })),
        ...result.embedding_models.map(id => ({ id, kind: 'embedding' as const })),
      ] }
    } catch (err) {
      // A provider may allow server clients but omit browser CORS headers.
      if (!(err instanceof TypeError || err instanceof DOMException && err.name === 'TimeoutError')) throw err
    }
  }
  return accountRequest(endpoint + '/discover', 'POST', { base: address, key: token })
}

async function pull() {
  if (pending.value) return
  pending.value = 'fetch'; error.value = ''; feedback.value = ''
  try {
    const result = await discover()
    const byId = new Map<string, Choice[]>()
    for (const c of choices.value) {
      const list = byId.get(c.id) || []
      list.push(c)
      byId.set(c.id, list)
    }
    const next: Choice[] = []
    const vectors: string[] = []
    for (const m of result.models) {
      if (m.kind === 'embedding' || isEmbeddingModel(m.id)) {
        vectors.push(m.id)
        byId.delete(m.id)
        continue
      }
      const previous = byId.get(m.id)
      if (previous) {
        next.push(...previous.map(c => ({ ...c, missing: false })))
        byId.delete(m.id)
      } else {
        next.push({ row: m.id, id: m.id, kind: m.kind || classifyModelKind(m.id) || 'chat', enabled: false })
      }
    }
    for (const group of byId.values()) {
      next.push(...group.filter(c => c.enabled).map(c => ({ ...c, missing: true })))
    }
    choices.value = next
    embeddings.value = vectors
    fetched.value = true
    feedback.value = '已拉取 ' + result.models.length + ' 个模型' + (result.skipped ? '，另有 ' + result.skipped + ' 项格式不支持' : '')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '拉取模型失败'
  } finally { pending.value = '' }
}

function toggleVisible() {
  const enabled = !visibleSelected.value
  for (const c of visible.value) c.enabled = enabled
}

async function save() {
  if (pending.value || !count.value || (!sameProvider.value && !fetched.value)) return
  error.value = ''
  const models: PlatformModels = { image: [], video: [], chat: [] }
  for (const c of choices.value) {
    if (c.enabled && !models[c.kind].includes(c.id)) models[c.kind].push(c.id)
  }
  for (const kind of kinds) {
    if (models[kind].length > 100) {
      error.value = labels[kind] + '模型最多可开放 100 个，当前已选 ' + models[kind].length + ' 个'
      return
    }
  }
  pending.value = 'save'
  try {
    await accountRequest(endpoint, props.initial.id ? 'PUT' : 'POST', { name: name.value.trim(), enabled: enabled.value, base: base.value.trim(), key: key.value, models })
    key.value = ''
    emit('saved')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '保存失败'
  } finally { pending.value = '' }
}
</script>

<template>
  <form @submit.prevent="save">
    <fieldset :disabled="!!pending">
      <label>供应商名称<input v-model="name" class="ka-input" placeholder="例如：商品图专线" maxlength="60" required /></label>
      <label>供应商地址<input v-model="base" type="url" class="ka-input" placeholder="https://api.example.com/v1" required /></label>
      <label>供应商 Key<input v-model="key" type="password" class="ka-input" autocomplete="new-password"
        :placeholder="sameProvider ? '留空沿用当前密钥' : '填写供应商提供的密钥'" /></label>
      <div class="model-heading">
        <strong>开放模型 <small v-if="choices.length">已选 {{ count }}</small></strong>
        <button type="button" class="ka-btn" :disabled="!base.trim() || (!sameProvider && !key.trim())" @click="pull">
          {{ pending === 'fetch' ? '正在拉取…' : '拉取模型' }}
        </button>
      </div>
      <div v-if="choices.length || fetched" class="model-report" aria-live="polite">
        <span>{{ fetched ? '本次拉取' : '已保存' }}：图片 {{ totals.image }} · 视频 {{ totals.video }} · 对话 {{ totals.chat }}<template v-if="embeddings.length"> · 向量 {{ embeddings.length }}</template></span>
        <small v-if="fetched && absentMedia">当前 Key 的列表中未识别到{{ absentMedia }}模型。请核对供应商的模型权限、令牌分组或模型别名。</small>
        <details v-if="embeddings.length"><summary>查看向量模型（不用于创作）</summary>{{ embeddings.join('、') }}</details>
      </div>
      <template v-if="choices.length">
        <div class="model-filters">
          <input v-model="query" type="search" class="ka-input" placeholder="搜索模型" aria-label="搜索模型" />
          <select v-model="filter" class="ka-input" aria-label="筛选模型类型">
            <option value="all">全部类型</option>
            <option v-for="k in kinds" :key="k" :value="k">{{ labels[k] }}（{{ choices.filter(c => c.kind === k).length }}）</option>
          </select>
        </div>
        <div class="model-selection">
          <label class="model-check"><input type="checkbox" :checked="visibleSelected" :disabled="!visible.length"
            :indeterminate="!visibleSelected && visible.some(c => c.enabled)" @change="toggleVisible" />全选当前列表（{{ visible.length }}）</label>
          <ul class="model-list">
            <li v-for="choice in visible" :key="choice.row">
              <label class="model-check"><input v-model="choice.enabled" type="checkbox" /><span>{{ choice.id }}<small v-if="choice.missing">本次未返回</small></span></label>
              <select v-model="choice.kind" class="model-kind" :aria-label="choice.id + ' 的模型类型'">
                <option v-for="k in kinds" :key="k" :value="k">{{ labels[k] }}</option>
              </select>
            </li>
            <li v-if="!visible.length">没有匹配的模型</li>
          </ul>
        </div>
      </template>
      <small v-else-if="!fetched">拉取后，勾选允许成员使用的模型。</small>
      <p v-if="error" role="alert">{{ error }}</p>
      <small v-else-if="feedback" role="status">{{ feedback }}</small>
      <label class="model-check"><input v-model="enabled" type="checkbox" />向成员开放此供应商</label>
      <div class="editor-actions"><button type="button" class="ka-btn" @click="$emit('cancel')">取消</button>
      <button class="ka-btn primary" :disabled="!name.trim() || !count || (!sameProvider && !fetched)">{{ pending === 'save' ? '正在保存…' : '保存供应商' }}</button></div>
    </fieldset>
  </form>
</template>

<style scoped>
fieldset { display: grid; gap: 14px; padding: 0; margin: 0; min-width: 0; border: 0; }
label { display: grid; gap: 6px; font-size: 13px; color: var(--st-text-2); }
.model-heading, .model-list li { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.editor-actions { display: flex; justify-content: flex-end; gap: 8px; }
.model-heading strong { font-size: 14px; }
.model-report { display: grid; gap: 5px; font-size: 13px; line-height: 1.55; overflow-wrap: anywhere; }
.model-report summary { cursor: pointer; color: var(--st-text-2); }
small { color: var(--st-text-3); font-weight: normal; }
.model-filters { display: grid; gap: 8px; grid-template-columns: minmax(0, 1fr) auto; }
.model-selection { border: 1px solid var(--st-border); border-radius: 10px; padding: 9px 12px; }
.model-check { display: flex; align-items: center; gap: 8px; cursor: pointer; min-width: 0; overflow-wrap: anywhere; }
.model-check input { flex: none; }
.model-list { list-style: none; margin: 8px 0 0; padding: 0; max-height: 220px; overflow-y: auto; }
.model-list li { font-size: 13px; padding: 7px 0; border-top: 1px solid var(--st-border); }
.model-list small { display: block; }
.model-kind { color: var(--st-text-2); background: var(--st-card); border: 1px solid var(--st-border); border-radius: 6px; padding: 3px; }
[role=alert] { color: var(--st-danger); margin: 0; }
</style>
