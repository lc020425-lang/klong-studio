<template>
  <Transition name="ka-dialog">
    <div v-if="open" class="ka-backdrop" @mousedown.self="$emit('close')">
      <section class="ka-modal ka-modal-compact" role="dialog" aria-modal="true" aria-label="设置">
        <header class="ka-modal-head">
          <strong style="font-size: 15px; letter-spacing: -0.015em">设置</strong>
          <button type="button" class="ka-icon-btn" title="关闭" @click="$emit('close')">
            <Icon icon="lucide:x" width="15" height="15" />
          </button>
        </header>

        <div class="ka-modal-tabs-wrap">
          <SegmentedTabs
            :model-value="section"
            :options="modalTabOptions"
            variant="capsule"
            block
            aria-label="设置分类"
            @update:model-value="$emit('update:section', $event)"
          />
        </div>

        <Transition name="ka-fade" mode="out-in">
          <!-- TAB 1: API KEYS -->
          <form v-if="section === 'connections'" key="connections" class="ka-modal-main" @submit.prevent="$emit('save-connection')">
            <div v-if="connections.length" class="ka-chip-row">
              <button
                v-for="conn in connections"
                :key="conn.id"
                type="button"
                class="ka-filter-pill"
                :class="{ active: editingConnectionId === conn.id }"
                @click="$emit('select-connection', conn.id)"
              >
                <span class="ka-status-dot" :style="{ background: conn.key_configured ? 'var(--st-ok)' : 'var(--st-warn)' }"></span>
                <span>{{ conn.name }}</span>
              </button>
              <button
                type="button"
                class="ka-filter-pill"
                :class="{ active: !editingConnectionId }"
                @click="$emit('new-connection')"
              >
                + 自定义供应商
              </button>
            </div>

            <p v-if="editingConnection?.key_source === 'platform'">
              {{ editingConnection.key_configured ? '平台供应商已就绪，可直接生成。' : '平台供应商尚待管理员配置。' }}
            </p>
            <template v-else>
            <div class="ka-field">
              <div class="ka-label">
                <span>接口地址</span>
                <a href="https://api.klong.lat/keys" target="_blank" rel="noreferrer" class="ka-link">获取密钥 ↗</a>
              </div>
              <input
                :value="connectionForm.base_url"
                class="ka-input"
                :disabled="editingConnection?.readonly"
                placeholder="https://api.klong.lat"
                @input="$emit('update-form', { base_url: ($event.target as HTMLInputElement).value })"
              />
            </div>

            <div class="ka-field">
              <label class="ka-label">
                <span>API Key</span>
              </label>
              <input
                :value="connectionForm.api_key"
                type="password"
                class="ka-input"
                :disabled="editingConnection?.readonly"
                :placeholder="editingConnection?.key_hint ? `已保存 (${editingConnection.key_hint})，留空保持不变` : '粘贴 sk-...'"
                autocomplete="off"
                @input="$emit('update-form', { api_key: ($event.target as HTMLInputElement).value })"
              />
            </div>

            <div class="ka-field">
              <label class="ka-label">
                <span>备注名称</span>
                <small style="font-weight: 400; color: var(--st-text-3)">可选</small>
              </label>
              <input
                :value="connectionForm.name"
                class="ka-input"
                :disabled="editingConnection?.readonly"
                placeholder="留空按分组自动命名"
                @input="$emit('update-form', { name: ($event.target as HTMLInputElement).value })"
              />
            </div>

            </template>
            <label
              v-if="!editingConnection?.readonly && isCustomGateway"
              style="display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--st-text-2); cursor: pointer"
            >
              <input
                type="checkbox"
                :checked="connectionForm.m2a_protocol"
                @change="$emit('update-form', { m2a_protocol: ($event.target as HTMLInputElement).checked })"
              />
              <span>启用 Media2API 协议头</span>
            </label>

            <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--st-text-3)">
              <span v-if="hasSyncedAny">
                已同步模型：图像 {{ syncedCounts.image }} / 视频 {{ syncedCounts.video }} / 对话 {{ syncedCounts.chat }}
              </span>
              <button
                type="button"
                class="ka-link"
                style="margin-left: auto"
                @click="$emit('update:section', 'storage')"
              >
                请求超时：{{ Math.round(requestTimeout / 60) }} 分钟 (调整)
              </button>
            </div>

            <div class="ka-modal-foot">
              <div style="display: flex; gap: 8px">
                <button
                  v-if="editingConnection && !editingConnection.readonly"
                  type="button"
                  class="ka-btn danger"
                  :disabled="savingConnection || testingConnection"
                  @click="$emit('delete-connection')"
                >
                  删除
                </button>
                <button
                  v-if="editingConnection && editingConnection.key_configured && editingConnection.key_source !== 'platform'"
                  type="button"
                  class="ka-btn"
                  :disabled="testingConnection || savingConnection"
                  @click="$emit('test-connection')"
                >
                  <Icon v-if="testingConnection" icon="lucide:loader-circle" class="spin" width="13" height="13" />
                  刷新模型
                </button>
              </div>

              <button
                v-if="!editingConnection?.readonly"
                type="submit"
                class="ka-btn primary"
                style="margin-left: auto; min-width: 96px"
                :disabled="savingConnection || testingConnection || (!editingConnection && !connectionForm.api_key.trim())"
              >
                <Icon v-if="savingConnection || testingConnection" icon="lucide:loader-circle" class="spin" width="14" height="14" />
                <span>{{ savingConnection || testingConnection ? '正在同步…' : '保存' }}</span>
              </button>
            </div>
          </form>

          <!-- TAB 2: STORAGE -->
          <div v-else-if="section === 'storage'" key="storage" class="ka-modal-main">
            <div class="ka-field">
              <div class="ka-label">
                <span>{{ runtimeMode === 'browser' ? '浏览器本地存储' : '作品保存目录' }}</span>
                <small style="font-weight: 400; color: var(--st-text-3)">{{ storageStatus.image_count }} 件 / {{ formatBytesFn(storageStatus.total_bytes) }}</small>
              </div>

              <template v-if="runtimeMode === 'local'">
                <div style="display: flex; gap: 8px">
                  <input
                    :value="storageDraftPath"
                    class="ka-input"
                    :disabled="storageStatus.locked || storageBusy"
                    @input="$emit('update:storageDraftPath', ($event.target as HTMLInputElement).value)"
                  />
                  <button v-if="!storageStatus.locked" type="button" class="ka-btn" :disabled="storageBusy" @click="$emit('pick-folder')">浏览</button>
                  <button type="button" class="ka-btn" :disabled="storageBusy" @click="$emit('open-folder')">打开</button>
                </div>
                <div v-if="!storageStatus.locked" class="ka-modal-foot" style="justify-content: flex-end">
                  <button type="button" class="ka-btn" :disabled="storageBusy" @click="$emit('reset-folder')">恢复默认</button>
                  <button type="button" class="ka-btn primary" :disabled="storageBusy || storageDraftPath.trim() === storageStatus.output_dir.trim()" @click="$emit('save-folder')">保存</button>
                </div>
              </template>
              <template v-else>
                <p style="margin: 2px 0 8px; font-size: 12px; line-height: 1.55; color: var(--st-text-3)">
                  零服务端落盘：API 密钥（浏览器不可导出 AES-GCM 256 位加密）、生成图片/视频与对话记录均保存在当前浏览器的本地 IndexedDB 中，多用户完全物理隔离、不占服务器磁盘。更换设备或清理浏览器数据前请先在「作品归档」打包下载重要作品。
                </p>
                <div style="display: flex; gap: 8px; margin-top: 4px">
                  <button v-if="!storageStatus.browser_persisted" type="button" class="ka-btn" :disabled="storageBusy" @click="$emit('persist-browser')">申请持久化</button>
                  <button type="button" class="ka-btn danger" :disabled="storageBusy" @click="$emit('clear-browser')">清空作品</button>
                </div>
              </template>
            </div>

            <div class="ka-field" style="margin-top: 4px">
              <div class="ka-label">
                <span>请求超时上限（默认 10 分钟）</span>
                <div style="display: inline-flex; align-items: center; gap: 5px; font-weight: 400; color: var(--st-text-3)">
                  <input
                    type="number"
                    min="1"
                    max="30"
                    :value="Math.round(requestTimeout / 60)"
                    class="ka-input"
                    style="width: 58px; height: 26px; padding: 0 7px; font-size: 12px; text-align: center"
                    @change="$emit('update:requestTimeout', Math.max(60, Math.min(1800, (Number(($event.target as HTMLInputElement).value) || 10) * 60)))"
                  />
                  <small>分钟</small>
                </div>
              </div>
              <SegmentedTabs
                :model-value="[300, 600, 900, 1200].includes(requestTimeout) ? requestTimeout : 0"
                :options="timeoutOptions"
                variant="capsule"
                size="sm"
                block
                aria-label="请求超时上限"
                @update:model-value="Number($event) > 0 && $emit('update:requestTimeout', Number($event))"
              />
            </div>

            <div class="ka-field">
              <div class="ka-label">
                <span>网络断连自动重试</span>
                <small style="font-weight: 400; color: var(--st-text-3)">仅针对连接中断与网关 5xx</small>
              </div>
              <SegmentedTabs
                :model-value="networkRetries"
                :options="retryOptions"
                variant="capsule"
                size="sm"
                block
                aria-label="网络断连自动重试"
                @update:model-value="$emit('update:networkRetries', Number($event))"
              />
            </div>
          </div>

          <!-- TAB 3: UPDATES -->
          <div v-else key="updates" class="ka-modal-main">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap">
              <div>
                <strong style="font-size: 14px">当前版本 v{{ appVersion }}</strong>
                <p style="margin: 4px 0 0; font-size: 12.5px; color: var(--st-text-3)">
                  {{ updateStatus.checking ? '正在检查版本…' : updateAvailable ? `可更新至 ${updateStatus.latestVersion}` : '当前已是最新版本' }}
                </p>
              </div>
              <div style="display: flex; gap: 8px">
                <button type="button" class="ka-btn" :disabled="updateStatus.checking || updatingSystem" @click="$emit('check-updates')">
                  <Icon icon="lucide:refresh-cw" :class="{ spin: updateStatus.checking }" width="13" height="13" />检查更新
                </button>
                <button v-if="runtimeMode === 'local'" type="button" class="ka-btn primary" :disabled="updatingSystem" @click="$emit('run-update')">
                  <Icon :icon="updatingSystem ? 'lucide:loader-circle' : 'lucide:arrow-up-circle'" :class="{ spin: updatingSystem }" width="14" height="14" />
                  {{ updatingSystem ? '更新中…' : '一键更新' }}
                </button>
              </div>
            </div>
          </div>
        </Transition>
      </section>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import SegmentedTabs from './SegmentedTabs.vue'

const props = defineProps<{
  open: boolean
  section: 'connections' | 'storage' | 'updates'
  runtimeMode: 'local' | 'browser'
  appVersion: string
  connections: Array<any>
  editingConnectionId: string
  editingConnection: Record<string, any> | null
  connectionForm: { name: string; base_url: string; api_key: string; default_model: string; m2a_protocol: boolean }
  testingConnection: boolean
  savingConnection: boolean
  syncedCounts: { image: number; video: number; chat: number }
  storageStatus: Record<string, any>
  storageDraftPath: string
  storageBusy: boolean
  requestTimeout: number
  networkRetries: number
  updateStatus: { latestVersion: string; checking: boolean; checked: boolean; error: string }
  updateAvailable: boolean
  updatingSystem: boolean
  formatBytesFn: (v: number) => string
}>()

defineEmits<{
  (e: 'close'): void
  (e: 'update:section', v: 'connections' | 'storage' | 'updates'): void
  (e: 'new-connection'): void
  (e: 'select-connection', id: string): void
  (e: 'delete-connection'): void
  (e: 'update-form', patch: Record<string, any>): void
  (e: 'test-connection'): void
  (e: 'save-connection'): void
  (e: 'update:storageDraftPath', v: string): void
  (e: 'pick-folder'): void
  (e: 'open-folder'): void
  (e: 'reset-folder'): void
  (e: 'save-folder'): void
  (e: 'persist-browser'): void
  (e: 'clear-browser'): void
  (e: 'update:requestTimeout', v: number): void
  (e: 'update:networkRetries', v: number): void
  (e: 'check-updates'): void
  (e: 'run-update'): void
}>()

const modalTabOptions = computed(() => [
  { value: 'connections', label: '密钥', icon: 'lucide:key-round' },
  { value: 'storage', label: '存储与网络', icon: 'lucide:hard-drive' },
  { value: 'updates', label: '更新', icon: 'lucide:refresh-cw', dot: props.updateAvailable },
])

const timeoutOptions = [
  { value: 300, label: '5 分钟' },
  { value: 600, label: '10 分钟 (默认)' },
  { value: 900, label: '15 分钟' },
  { value: 1200, label: '20 分钟' },
]

const retryOptions = [
  { value: 0, label: '不重试' },
  { value: 1, label: '重试 1 次' },
  { value: 2, label: '重试 2 次' },
]

const isCustomGateway = computed(() => {
  const url = String(props.connectionForm.base_url || '').trim().toLowerCase()
  return Boolean(url && !url.includes('klong.lat'))
})

const hasSyncedAny = computed(() => (
  props.syncedCounts.image + props.syncedCounts.video + props.syncedCounts.chat > 0
))
</script>
