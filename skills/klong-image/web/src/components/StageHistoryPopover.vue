<template>
  <div v-if="items.length" ref="rootEl" class="ka-hist-pop-wrap">
    <button
      type="button"
      class="ka-hist-trigger"
      :class="{ open: isOpen, 'has-active': Boolean(activeId) }"
      @click="isOpen = !isOpen"
    >
      <span v-if="runningCount > 0" class="ka-hist-live-dot" aria-hidden="true"></span>
      <Icon v-else icon="lucide:history" width="13.5" height="13.5" class="ka-hist-trigger-icon" />
      <span class="ka-hist-trigger-label">{{ triggerLabel }}</span>
      <span class="ka-hist-count-pill">{{ items.length }}</span>
      <Icon icon="lucide:chevron-down" width="13" height="13" class="ka-hist-chevron" :class="{ open: isOpen }" />
    </button>

    <Transition name="ka-pop">
      <div v-if="isOpen" class="ka-hist-panel" role="dialog" :aria-label="panelTitle">
        <header class="ka-hist-head">
          <div class="ka-hist-head-left">
            <strong>{{ panelTitle }}</strong>
            <span>{{ items.length }} 条</span>
          </div>
          <div class="ka-hist-head-actions">
            <button
              v-if="failedIds.length"
              type="button"
              class="ka-hist-head-btn warn"
              title="一键清理所有失败的任务记录"
              @click="emitClearFailed"
            >
              清除失败 ({{ failedIds.length }})
            </button>
            <button
              v-if="deletableIds.length"
              type="button"
              class="ka-hist-head-btn"
              title="清空任务记录列表（不影响作品归档中已保存的原图）"
              @click="emitClearAll"
            >
              清空记录
            </button>
          </div>
        </header>

        <div class="ka-hist-list">
          <button
            type="button"
            class="ka-hist-wall-item"
            :class="{ active: !activeId }"
            @click="selectWall"
          >
            <span class="ka-hist-wall-icon">
              <Icon icon="lucide:layout-grid" width="14" height="14" />
            </span>
            <span class="ka-hist-wall-text">{{ wallLabel }}</span>
            <Icon v-if="!activeId" icon="lucide:check" width="13.5" height="13.5" style="color: var(--st-text)" />
          </button>

          <div
            v-for="item in items"
            :key="item.id"
            class="ka-hist-row"
            :class="{
              active: activeId === item.id,
              'is-failed': item.status === 'failed' && !(item.succeeded && item.succeeded > 0),
            }"
            @click="selectItem(item)"
          >
            <div class="ka-hist-thumb">
              <img v-if="item.thumbnail_url" :src="item.thumbnail_url" alt="" loading="lazy" />
              <video
                v-else-if="item.video_url"
                :src="item.video_url"
                muted
                playsinline
                preload="metadata"
              ></video>
              <Icon
                v-else-if="['queued', 'running'].includes(item.status)"
                icon="lucide:loader-circle"
                class="spin"
                width="15"
                height="15"
              />
              <Icon
                v-else-if="item.status === 'failed'"
                icon="lucide:triangle-alert"
                width="15"
                height="15"
                style="color: var(--st-danger)"
              />
              <Icon
                v-else
                :icon="mediaType === 'video' ? 'lucide:clapperboard' : 'lucide:image'"
                width="15"
                height="15"
              />
            </div>

            <div class="ka-hist-meta">
              <div class="ka-hist-title-row">
                <span class="ka-hist-item-title" :title="item.prompt || itemTitle(item)">{{ itemTitle(item) }}</span>
                <span v-if="['queued', 'running'].includes(item.status)" class="ka-hist-tag running">生成中</span>
                <span v-else-if="item.status === 'failed' && (item.succeeded || 0) > 0" class="ka-hist-tag warn">
                  {{ item.succeeded }}/{{ item.count || 1 }}张
                </span>
                <span v-else-if="item.status === 'failed'" class="ka-hist-tag danger">未完成</span>
              </div>
              <div class="ka-hist-sub-row">
                <span class="ka-hist-model">{{ item.model }}</span>
                <span v-if="mediaType === 'image' && (item.count || 1) > 1">{{ item.count }}张</span>
                <span v-if="formatRelTime(item.updated_at || item.created_at)">{{ formatRelTime(item.updated_at || item.created_at) }}</span>
              </div>
            </div>

            <div class="ka-hist-actions" @click.stop>
              <button
                v-if="item.prompt"
                type="button"
                class="ka-hist-icon-btn"
                title="回填提示词与模型到左侧控制栏"
                @click="$emit('refill', item); isOpen = false"
              >
                <Icon icon="lucide:corner-up-left" width="13" height="13" />
              </button>
              <button
                v-if="!['queued', 'running'].includes(item.status)"
                type="button"
                class="ka-hist-icon-btn danger"
                title="删除此条记录"
                @click="$emit('delete', item)"
              >
                <Icon icon="lucide:trash-2" width="13" height="13" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { deriveSmartJobTitle } from '../studioRuntime'

export interface HistoryRecordItem {
  id: string
  media_type?: 'image' | 'video'
  name: string
  status: string
  created_at: string
  updated_at?: string
  model: string
  prompt?: string
  count: number
  succeeded?: number
  failed?: number
  thumbnail_url?: string
  video_url?: string
  error?: string
}

const props = withDefaults(defineProps<{
  items: HistoryRecordItem[]
  activeId?: string
  mediaType?: 'image' | 'video'
  wallLabel?: string
  panelTitle?: string
}>(), {
  activeId: '',
  mediaType: 'image',
  wallLabel: '近期作品墙',
  panelTitle: '创作记录',
})

const emit = defineEmits<{
  (e: 'select', jobId: string): void
  (e: 'refill', item: HistoryRecordItem): void
  (e: 'delete', item: HistoryRecordItem): void
  (e: 'delete-many', ids: string[]): void
}>()

const rootEl = ref<HTMLElement | null>(null)
const isOpen = ref(false)

function itemTitle(item: HistoryRecordItem): string {
  return deriveSmartJobTitle(item.prompt, item.name, props.mediaType)
}

const activeItem = computed(() => props.items.find((i) => i.id === props.activeId) || null)

const triggerLabel = computed(() => {
  if (activeItem.value) return itemTitle(activeItem.value)
  return '创作记录'
})

const runningCount = computed(() => props.items.filter((i) => ['queued', 'running'].includes(i.status)).length)

const failedIds = computed(() => (
  props.items
    .filter((i) => i.status === 'failed' && !['queued', 'running'].includes(i.status))
    .map((i) => i.id)
))

const deletableIds = computed(() => (
  props.items
    .filter((i) => !['queued', 'running'].includes(i.status))
    .map((i) => i.id)
))

function selectWall() {
  emit('select', '')
  isOpen.value = false
}

function selectItem(item: HistoryRecordItem) {
  emit('select', item.id)
  isOpen.value = false
}

function emitClearFailed() {
  if (failedIds.value.length) {
    emit('delete-many', [...failedIds.value])
  }
}

function emitClearAll() {
  if (deletableIds.value.length) {
    emit('delete-many', [...deletableIds.value])
    isOpen.value = false
  }
}

function formatRelTime(iso?: string): string {
  if (!iso) return ''
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 45) return '刚刚'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}分钟前`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}小时前`
  const d = new Date(ts)
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function onDocPointerDown(event: MouseEvent) {
  if (!isOpen.value) return
  const target = event.target as Node | null
  if (rootEl.value && target && !rootEl.value.contains(target)) {
    isOpen.value = false
  }
}

function onDocKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && isOpen.value) {
    isOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('mousedown', onDocPointerDown)
  document.addEventListener('keydown', onDocKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocPointerDown)
  document.removeEventListener('keydown', onDocKeydown)
})
</script>
