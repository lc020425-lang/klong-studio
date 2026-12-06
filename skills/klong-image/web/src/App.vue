<template>
  <div class="ka-app">
    <!-- ==================== 1. TOP NAVIGATION BAR (kl-api Capsule Glider Style) ==================== -->
    <header class="ka-navbar">
      <div class="ka-brand">
        <button
          v-if="activeView === 'agent'"
          type="button"
          class="ka-mobile-menu-btn"
          title="对话记录"
          @click="toggleAgentSidebar"
        >
          <Icon icon="lucide:menu" width="18" height="18" />
        </button>

        <button type="button" class="ka-brand-home" @click="switchView('agent')">
          <span class="ka-dino-badge">
            <img src="/logo.png" alt="小恐龙" />
          </span>
          <span class="ka-brand-title">{{ account ? '图绘工作台' : '小恐龙工作台' }}</span>
          <span class="ka-mobile-nav-title">{{ mobileHeaderTitle }}</span>
        </button>
        <button
          type="button"
          class="ka-ver-pill"
          :class="{ 'update-ready': updateAvailable }"
          :title="updateAvailable ? `可更新至 ${updateStatus.latestVersion}` : '版本与检查更新'"
          @click="openSettings('updates')"
        >
          <span>v{{ appVersion }}</span>
          <span v-if="updateAvailable" class="ka-ver-badge">可更新</span>
        </button>
        <a
          class="ka-github-link"
          href="https://github.com/yukkcat/klong-studio"
          target="_blank"
          rel="noreferrer"
          title="GitHub 开源仓库 (yukkcat/klong-studio)"
          aria-label="GitHub 开源仓库"
        >
          <Icon icon="lucide:github" width="15" height="15" />
        </a>
      </div>

      <!-- Center Capsule Switcher (Screenshot 2 Stadium Track + Spring Glider, No "工作台", No Counts) -->
      <nav class="ka-nav-center" aria-label="主工作区导航">
        <SegmentedTabs
          :model-value="activeView"
          :options="headerNavOptions"
          variant="capsule"
          aria-label="主工作区导航"
          @update:model-value="switchView($event)"
        />
      </nav>

      <!-- Right Utilities -->
      <div class="ka-nav-right">
        <button v-if="account" type="button" class="ka-btn sm" :aria-label="account.admin ? '管理后台' : '账户设置'" @click="$emit('open-account')">{{ account.admin ? '管理后台' : '账户' }}</button>
        <button
          v-if="activeView === 'agent' && inspectorEntries.length"
          type="button"
          class="ka-mobile-inspector-btn"
          @click="agentInspectorOpen = !agentInspectorOpen"
        >
          <span class="ka-inspector-dot" :class="{ running: hasRunningInspectorJob }"></span>
          <span>执行台</span>
        </button>

        <button
          type="button"
          class="ka-nav-link"
          :title="runtimeMode === 'local' ? '本地智能体连接与一键复制 AI 配置文案' : '了解本机 CLI 联动与一键挂载 Skill'"
          @click="openAgentSetupModal(activeView === 'agent' && agentEngine !== 'api' ? agentEngine : 'all')"
        >
          <Icon icon="lucide:wand-sparkles" width="13.5" height="13.5" />
          <span>{{ runtimeMode === 'local' ? 'AI 配置' : '本地联动' }}</span>
        </button>

        <a
          class="ka-nav-link"
          href="https://docs.klong.lat"
          target="_blank"
          rel="noreferrer"
        >
          文档
        </a>

        <button
          type="button"
          class="ka-ghost-icon"
          :title="colorTheme === 'dark' ? '切换浅色主题' : '切换深色主题'"
          @click="toggleColorTheme"
        >
          <Icon :icon="colorTheme === 'dark' ? 'lucide:sun' : 'lucide:moon'" width="17" height="17" />
        </button>

        <button
          type="button"
          class="ka-keyring-pill"
          :class="{ unconfigured: !hasAnyReadyKey }"
          :title="account ? '供应商设置' : '配置 API 密钥'"
          @click="openSettings('connections')"
        >
          <span class="ka-status-dot"></span>
          <span class="ka-keyring-text-desktop">{{ !hasAnyReadyKey ? (account ? '供应商待配置' : '配置密钥') : (readyGroupCount > 1 ? `${readyGroupCount} 组密钥` : activeConnectionLabel) }}</span>
          <span class="ka-keyring-text-mobile">{{ !hasAnyReadyKey ? '配密钥' : (readyGroupCount > 1 ? `${readyGroupCount} 组` : '已就绪') }}</span>
        </button>
      </div>
    </header>

    <!-- ==================== 2. MAIN VIEWPORT ==================== -->
    <main class="ka-main">
      <Transition name="ka-page" mode="out-in">
        <!-- ---------- PAGE 1: 小恐龙 AGENT MULTIMODAL WORKSPACE ---------- -->
        <section
          v-if="activeView === 'agent'"
          key="agent"
          class="ka-agent-shell"
          :class="{
            'has-left-panel': agentSidebarOpen,
            'has-right-panel': agentInspectorOpen && inspectorEntries.length > 0,
          }"
        >
          <!-- Mobile Drawer Scrim Backdrops -->
          <div
            v-if="agentSidebarOpen"
            class="ka-mobile-scrim is-sidebar-scrim"
            aria-hidden="true"
            @click="toggleAgentSidebar"
          ></div>
          <div
            v-if="agentInspectorOpen && inspectorEntries.length > 0"
            class="ka-mobile-scrim is-inspector-scrim"
            aria-hidden="true"
            @click="agentInspectorOpen = false"
          ></div>

          <!-- Collapsible Left History Sidebar -->
          <aside class="ka-agent-sidebar" :class="{ collapsed: !agentSidebarOpen }" aria-label="历史对话侧栏">
            <div class="ka-sidebar-inner">
              <div class="ka-sidebar-head">
                <span class="ka-sidebar-title">对话记录</span>
                <div style="display: inline-flex; align-items: center; gap: 4px">
                  <button type="button" class="ka-icon-btn" title="新对话" @click="startNewAgentSession">
                    <Icon icon="lucide:plus" width="15" height="15" />
                  </button>
                  <button type="button" class="ka-icon-btn" title="收起侧栏" @click="toggleAgentSidebar">
                    <Icon icon="lucide:panel-left-close" width="15" height="15" />
                  </button>
                </div>
              </div>

              <div class="ka-sidebar-list">
                <div v-if="!agentSessions.length" class="ka-sidebar-empty">
                  暂无历史对话
                </div>

                <div
                  v-for="sess in agentSessions"
                  :key="sess.id"
                  class="ka-session-item"
                  :class="{ active: activeAgentSession?.id === sess.id }"
                  @click="openAgentSession(sess.id)"
                >
                  <span v-if="sess.status === 'running'" class="ka-status-dot" style="flex-shrink: 0"></span>
                  <span class="ka-session-title">{{ sess.title || '新对话' }}</span>
                  <button
                    type="button"
                    class="ka-session-del"
                    title="删除对话"
                    @click.stop="deleteAgentSession(sess.id)"
                  >
                    <Icon icon="lucide:trash-2" width="13" height="13" />
                  </button>
                </div>
              </div>
            </div>
          </aside>

          <!-- Right Main Chat Canvas -->
          <div class="ka-agent-main">
            <!-- Floating Sidebar Expand Trigger when Collapsed -->
            <div v-if="!agentSidebarOpen" class="ka-sidebar-float-trigger">
              <button type="button" class="ka-icon-btn" title="展开对话记录" @click="toggleAgentSidebar">
                <Icon icon="lucide:panel-left-open" width="16" height="16" />
              </button>
            </div>

            <!-- Floating Right Execution Inspector Trigger when Collapsed -->
            <div v-if="inspectorEntries.length && !agentInspectorOpen" class="ka-inspector-float-trigger">
              <button type="button" class="ka-inspector-open-pill" title="展开工具执行台" @click="agentInspectorOpen = true">
                <span class="ka-inspector-dot" :class="{ running: hasRunningInspectorJob }"></span>
                <span>执行台 ({{ inspectorEntries.length }})</span>
                <Icon icon="lucide:panel-right-open" width="14" height="14" />
              </button>
            </div>

            <div ref="agentScrollEl" class="ka-agent-scroll">
              <div class="ka-agent-column">
                <!-- Empty State (Vertically Centered) -->
                <div v-if="!activeAgentSession || !activeAgentSession.messages?.length" class="ka-agent-hero">
                  <img src="/logo.png" alt="小恐龙 Agent" class="ka-hero-avatar" />
                  <h1>{{ agentDisplayName(agentEngine) }}</h1>
                  <p>
                    {{
                      agentEngine === 'api'
                        ? '支持实时联网检索、网页正文读取、内置词库参考，或一句话直接调用生图与视频模型创作。'
                        : `已连接本机 ${agentDisplayName(agentEngine)}，原生支持联网、Skills、MCP 与本地创作联动。`
                    }}
                  </p>
                </div>

                <!-- Left / Right Conversation Stream -->
                <div v-else class="ka-chat-stream">
                  <template v-for="msg in activeAgentSession.messages" :key="msg.id">
                    <!-- User Message (Right-Aligned Soft Rounded Bubble) -->
                    <div v-if="msg.role === 'user'" class="ka-msg-row is-user">
                      <div v-if="msg.asset_ids?.length" class="ka-user-refs">
                        <template v-for="aid in msg.asset_ids" :key="aid">
                          <img
                            v-if="assetById(aid)"
                            :src="assetById(aid)?.url"
                            alt="参考图"
                            class="ka-user-ref-thumb"
                          />
                        </template>
                      </div>
                      <div class="ka-user-bubble">{{ msg.content }}</div>
                    </div>

                    <!-- Assistant Message (Left-Aligned 小恐龙 Agent Block) -->
                    <div v-else class="ka-msg-row is-assistant">
                      <div class="ka-agent-avatar">
                        <img src="/logo.png" alt="小恐龙 Agent" />
                      </div>

                      <div class="ka-agent-body">
                        <div class="ka-agent-meta">
                          <span class="ka-agent-name">{{ agentDisplayName(msg.engine) }}</span>
                          <span v-if="cleanMsgModelLabel(msg.model)" class="ka-msg-model">{{ cleanMsgModelLabel(msg.model) }}</span>
                          <span v-if="formatEffortShort(msg.reasoning_effort)" class="ka-pill">{{ formatEffortShort(msg.reasoning_effort) }}</span>
                          <span v-if="msg.stopped" class="ka-pill">已停止</span>
                        </div>

                        <!-- Collapsible Streaming Thinking Block -->
                        <div
                          v-if="msg.thinking || msg.has_reasoning || msg.reasoning_tokens > 0 || (msg.status === 'streaming' && !msg.content && !(msg.tool_calls?.length))"
                          class="ka-think-box"
                          :class="{ expanded: isThinkExpanded(msg), 'is-live': msg.status === 'streaming' && !msg.thinking_done }"
                        >
                          <button
                            type="button"
                            class="ka-think-toggle"
                            :style="{ cursor: msg.thinking ? 'pointer' : 'default' }"
                            @click="toggleThink(msg)"
                          >
                            <Icon
                              :icon="msg.status === 'streaming' && !msg.thinking_done ? 'lucide:loader-circle' : 'lucide:lightbulb'"
                              :class="{ spin: msg.status === 'streaming' && !msg.thinking_done }"
                              width="13"
                              height="13"
                            />
                            <span class="ka-think-toggle-label">
                              {{
                                msg.status === 'streaming' && !msg.thinking_done
                                  ? (extractActiveThinkingHeadline(msg.thinking)
                                      ? `正在思考：${extractActiveThinkingHeadline(msg.thinking)}`
                                      : '正在深度思考…')
                                  : '已深度思考'
                              }}
                            </span>
                            <span v-if="msg.thinking_seconds" class="ka-think-sec">{{ msg.thinking_seconds }}s</span>
                            <Icon
                              v-if="msg.thinking"
                              icon="lucide:chevron-right"
                              width="13"
                              height="13"
                              class="ka-think-chevron"
                            />
                          </button>

                          <div
                            v-if="msg.thinking && isThinkExpanded(msg)"
                            class="ka-think-content ka-md-prose"
                            v-html="renderThinkingHtml(msg.thinking, msg.status === 'streaming' && !msg.thinking_done)"
                          ></div>
                        </div>

                        <!-- Live Tool Call Traces (Click to Focus in Right Execution Panel) -->
                        <div v-if="msg.tool_calls?.length" class="ka-tool-list">
                          <button
                            v-for="(tc, tIdx) in msg.tool_calls"
                            :key="tIdx"
                            type="button"
                            class="ka-tool-pill clickable"
                            :class="{
                              running: tc.status === 'running',
                              awaiting: tc.status === 'awaiting_approval',
                              error: tc.status === 'error',
                            }"
                            title="在右侧执行台查看或审批"
                            @click="focusInspectorTool(msg.id, Number(tIdx))"
                          >
                            <Icon
                              :icon="
                                tc.status === 'awaiting_approval'
                                  ? 'lucide:shield-check'
                                  : tc.status === 'running'
                                    ? 'lucide:loader-circle'
                                    : tc.status === 'error'
                                      ? 'lucide:circle-x'
                                      : tc.name === 'web_search'
                                        ? 'lucide:globe'
                                        : tc.name === 'fetch_webpage'
                                          ? 'lucide:book-open'
                                          : tc.name === 'search_prompt_library'
                                            ? 'lucide:library'
                                            : 'lucide:wrench'
                              "
                              :class="{ spin: tc.status === 'running' }"
                              width="12"
                              height="12"
                            />
                            <span>{{ formatToolCallSummary(tc) }}</span>
                            <Icon icon="lucide:chevron-right" width="12" height="12" style="opacity: 0.6" />
                          </button>
                        </div>

                        <!-- Streamed Markdown Prose Content -->
                        <div
                          v-if="msg.content"
                          class="ka-msg-prose ka-md-prose"
                          :class="{ 'is-error': msg.is_error }"
                          @click="onProseClick"
                        >
                          <div class="ka-md-body" v-html="renderMarkdownHtml(msg.content, msg.status === 'streaming')"></div>
                          <span v-if="msg.status === 'streaming'" class="ka-stream-caret"></span>
                        </div>

                        <!-- Embedded Generation Result Cards -->
                        <div v-for="jref in (msg.jobs || [])" :key="jref.id" class="ka-plan-card">
                          <template v-if="agentJobsById[jref.id]">
                            <div class="ka-plan-head">
                              <strong style="font-size: 13.5px">
                                {{ agentJobsById[jref.id].media_type === 'video' ? '视频生成结果' : '图像生成结果' }}
                              </strong>
                              <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap">
                                <span v-if="agentJobsById[jref.id].connection_name" class="ka-pill">{{ agentJobsById[jref.id].connection_name }}</span>
                                <span class="ka-pill">{{ agentJobsById[jref.id].model }}</span>
                                <span v-if="jref.output_format || (agentJobsById[jref.id].output_format && agentJobsById[jref.id].output_format !== 'auto')" class="ka-pill">
                                  {{ String(jref.output_format || agentJobsById[jref.id].output_format).toUpperCase() }}
                                </span>
                                <span class="ka-pill">
                                  {{ agentJobsById[jref.id].media_type === 'video'
                                    ? `${agentJobsById[jref.id].resolution || '720p'} / ${agentJobsById[jref.id].aspect_ratio || '16:9'}`
                                    : (agentJobsById[jref.id].image_size || agentJobsById[jref.id].size || '自适应') }}
                                </span>
                                <span
                                  class="ka-pill"
                                  :class="{
                                    ok: agentJobsById[jref.id].status === 'completed',
                                    err: agentJobsById[jref.id].status === 'failed',
                                  }"
                                >
                                  {{ statusLabel(agentJobsById[jref.id].status) }}
                                </span>
                              </div>
                            </div>

                            <div
                              v-if="agentJobsById[jref.id].media_type === 'video' && ['queued', 'running'].includes(agentJobsById[jref.id].status)"
                              class="ka-plan-loading"
                            >
                              <div style="display: inline-flex; align-items: center; gap: 8px">
                                <Icon icon="lucide:loader-circle" class="spin" width="16" height="16" />
                                <span>
                                  正在渲染 {{ agentJobsById[jref.id].model }}
                                  <template v-if="extractJobProgressPercent(agentJobsById[jref.id]) > 0">
                                    ({{ extractJobProgressPercent(agentJobsById[jref.id]) }}%)
                                  </template>
                                  …
                                </span>
                              </div>
                              <div class="ka-shimmer-track" style="max-width: 240px">
                                <div
                                  v-if="extractJobProgressPercent(agentJobsById[jref.id]) > 0"
                                  class="ka-progress-fill"
                                  :style="{ width: `${Math.max(5, extractJobProgressPercent(agentJobsById[jref.id]))}%` }"
                                ></div>
                                <div v-else class="ka-shimmer-bar"></div>
                              </div>
                            </div>

                            <div
                              v-else-if="agentJobsById[jref.id].status === 'failed' && !(agentJobsById[jref.id].result?.images?.length)"
                              class="ka-plan-error"
                            >
                              <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px">
                                <strong style="font-size: 12.5px; color: var(--st-text)">{{ parseFriendlyJobError(agentJobsById[jref.id].error).title }}</strong>
                                <span style="font-size: 12px; color: var(--st-text-2); word-break: break-word">{{ parseFriendlyJobError(agentJobsById[jref.id].error).summary }}</span>
                              </div>
                              <div style="display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; flex-wrap: wrap">
                                <button
                                  v-if="agentJobsById[jref.id].remote_task_id"
                                  type="button"
                                  class="ka-btn sm primary"
                                  :disabled="rerunningInspectorJob"
                                  @click="resumeFailedAgentVideoJob(jref, agentJobsById[jref.id])"
                                >
                                  <Icon :icon="rerunningInspectorJob ? 'lucide:loader-circle' : 'lucide:cloud-download'" :class="{ spin: rerunningInspectorJob }" width="12" height="12" />续取成片
                                </button>
                                <button
                                  v-if="jref.prompt"
                                  type="button"
                                  class="ka-btn sm"
                                  @click="retryFailedAgentJob(jref)"
                                >
                                  <Icon icon="lucide:refresh-cw" width="12" height="12" />带入工作台重试
                                </button>
                              </div>
                            </div>

                            <div v-else-if="agentJobsById[jref.id].result?.videos?.length" class="ka-plan-shot is-video">
                              <video
                                :src="agentJobsById[jref.id].result.videos[0].url"
                                controls
                                autoplay
                                loop
                                muted
                                playsinline
                              ></video>
                            </div>

                            <div
                              v-else-if="(agentJobsById[jref.id].result?.images?.length) || ['queued', 'running'].includes(agentJobsById[jref.id].status)"
                              class="ka-plan-grid"
                              :class="{ single: Math.max(agentJobsById[jref.id].result?.images?.length || 0, Number(agentJobsById[jref.id].count) || 1) === 1 }"
                            >
                              <div
                                v-for="img in (agentJobsById[jref.id].result?.images || [])"
                                :key="img.id || img.index"
                                class="ka-plan-shot"
                                style="position: relative; overflow: hidden"
                                @click="openGeneratedImage(img)"
                              >
                                <div v-if="!isImgLoaded(img.url)" class="ka-img-shimmer" aria-hidden="true"></div>
                                <img
                                  :src="img.url"
                                  alt=""
                                  class="ka-progressive-img"
                                  :class="{ 'is-loaded': isImgLoaded(img.url) }"
                                  @load="markImgLoaded(img.url)"
                                  @error="markImgLoaded(img.url)"
                                />
                              </div>
                              <div
                                v-for="rem in (['queued', 'running'].includes(agentJobsById[jref.id].status) ? Math.max(0, (Number(agentJobsById[jref.id].count) || 1) - (agentJobsById[jref.id].result?.images?.length || 0)) : 0)"
                                :key="`ag-skel-${rem}`"
                                class="ka-batch-skeleton-card"
                                style="aspect-ratio: 1 / 1; min-height: 180px"
                              >
                                <div class="ka-img-shimmer" aria-hidden="true"></div>
                                <div class="ka-skeleton-center">
                                  <div class="ka-skeleton-ring">
                                    <Icon icon="lucide:loader-circle" class="spin" width="16" height="16" />
                                  </div>
                                  <strong class="ka-skeleton-title">
                                    正在渲染 {{ (jref.output_format || '').toUpperCase() || agentJobsById[jref.id].model }}
                                  </strong>
                                </div>
                              </div>
                            </div>

                            <div v-if="agentJobsById[jref.id].status === 'completed'" class="ka-plan-actions">
                              <template v-if="agentJobsById[jref.id].result?.images?.length">
                                <button type="button" class="ka-btn sm" @click="sendJobToImage(agentJobsById[jref.id])">
                                  <Icon icon="lucide:pencil" width="13" height="13" />精修改图
                                </button>
                                <button type="button" class="ka-btn sm" @click="sendJobToVideo(agentJobsById[jref.id])">
                                  <Icon icon="lucide:video" width="13" height="13" />一键转视频
                                </button>
                                <a
                                  :href="downloadHref(agentJobsById[jref.id].result.images[0].url)"
                                  download
                                  class="ka-btn sm primary"
                                  style="margin-left: auto"
                                >
                                  <Icon icon="lucide:download" width="13" height="13" />下载原图
                                </a>
                              </template>
                              <template v-else-if="agentJobsById[jref.id].result?.videos?.length">
                                <a
                                  :href="downloadHref(agentJobsById[jref.id].result.videos[0].url)"
                                  download
                                  class="ka-btn sm primary"
                                >
                                  <Icon icon="lucide:download" width="13" height="13" />下载视频
                                </a>
                              </template>
                            </div>
                          </template>
                        </div>
                      </div>
                    </div>
                  </template>
                </div>
              </div>
            </div>

            <!-- Floating Bottom Composer Card (+ 新对话 & Stop Button Inside) -->
            <div class="ka-composer-dock">
              <input
                ref="agentFileInput"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                style="display: none"
                @change="onAgentFilePick"
              />
              <div
                class="ka-composer-card"
                :class="{ 'is-dragover': agentDragOver }"
                @dragover.prevent="agentDragOver = true"
                @dragleave="agentDragOver = false"
                @drop.prevent="onAgentDrop"
              >
                <!-- Quick Asset Reference Strip (+ Direct Local Upload Tile) -->
                <div v-if="agentAssetPickerOpen" class="ka-composer-asset-strip">
                  <button
                    type="button"
                    class="ka-ref-dash"
                    style="width: 46px; height: 46px; flex-shrink: 0; font-size: 10.5px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px"
                    title="从本地相册或电脑上传图片"
                    @click="agentFileInput?.click()"
                  >
                    <Icon icon="lucide:upload" width="14" height="14" />
                    <span>上传</span>
                  </button>
                  <button
                    v-for="img in boardImageAssets.slice(0, 10)"
                    :key="img.id"
                    type="button"
                    class="ka-ref-tile"
                    style="width: 46px; height: 46px; flex-shrink: 0"
                    :title="img.name"
                    @click="attachAgentAsset(img)"
                  >
                    <img :src="img.url" :alt="img.name" />
                  </button>
                </div>

                <div class="ka-composer-top">
                  <button
                    type="button"
                    class="ka-ref-dash"
                    :disabled="uploadingAgentImage"
                    :title="boardImageAssets.length ? '上传本地图片或引用近期作品' : '上传或粘贴参考图'"
                    @click="onAgentRefClick"
                  >
                    <Icon :icon="uploadingAgentImage ? 'lucide:loader-circle' : 'lucide:image-plus'" :class="{ spin: uploadingAgentImage }" width="18" height="18" />
                  </button>

                  <div v-for="a in agentAttachedAssets" :key="a.id" class="ka-ref-tile">
                    <img :src="a.url" :alt="a.name" />
                    <button type="button" class="ka-ref-del" @click="removeAgentAsset(a.id)">
                      <Icon icon="lucide:x" width="10" height="10" />
                    </button>
                  </div>

                  <textarea
                    ref="agentInputEl"
                    v-model="agentDraft"
                    class="ka-composer-input"
                    placeholder="直接提问、粘贴/拖入图片识图，或描述要生成的画面与镜头意图…"
                    @input="resizeAgentComposer"
                    @keydown="onAgentKeydown"
                  ></textarea>
                </div>

                <div class="ka-composer-bottom">
                  <div class="ka-composer-pills">
                    <CustomSelect
                      :model-value="agentEngine"
                      :options="agentEngineSelectOptions"
                      variant="pill"
                      :searchable="false"
                      :min-menu-width="242"
                      @update:model-value="onPickAgentEngine(String($event))"
                    />

                    <CustomSelect
                      v-if="agentEngine === 'api'"
                      :model-value="resolveScopedModelValue(agentConnectionId, agentModel, agentModelSelectOptions)"
                      :options="agentModelSelectOptions"
                      variant="pill"
                      :unconfigured="!hasAnyReadyKey"
                      :placeholder="!hasAnyReadyKey ? '配置密钥' : '选择对话模型'"
                      search-placeholder="搜索对话模型或分组…"
                      empty-text="当前密钥下暂无对话模型"
                      show-empty-action
                      empty-action-label="添加密钥"
                      allow-custom
                      :min-menu-width="276"
                      @update:model-value="onPickScopedAgentModel($event)"
                      @intercept="openSettings('connections')"
                      @empty-action="openSettings('connections'); startNewConnection()"
                    />
                    <CustomSelect
                      v-else
                      :model-value="cliAgentModel"
                      :options="cliModelSelectOptions"
                      variant="pill"
                      placeholder="选择模型"
                      search-placeholder="搜索或直接输入模型 ID…"
                      empty-text="输入自定义模型名称回车即可使用"
                      allow-custom
                      :searchable="true"
                      :min-menu-width="248"
                      @update:model-value="onPickCliAgentModel(String($event))"
                    />

                    <CustomSelect
                      :model-value="agentReasoningEffort"
                      :options="reasoningEffortSelectOptions"
                      variant="pill"
                      icon="lucide:brain"
                      :searchable="false"
                      :min-menu-width="206"
                      @update:model-value="onPickReasoningEffort(String($event))"
                    />

                    <button
                      type="button"
                      class="ka-composer-pill-btn"
                      :class="{ 'is-auto-mode': agentApprovalMode === 'auto' }"
                      :title="agentApprovalMode === 'manual' ? '当前：调用生图/视频前滑出右侧面板选模型与参数（点击切换自动执行）' : '当前：免询问直接调用工具（点击切换手动审批）'"
                      @click="toggleAgentApprovalMode"
                    >
                      <Icon :icon="agentApprovalMode === 'manual' ? 'lucide:shield-check' : 'lucide:zap'" width="13" height="13" />
                      <span>{{ agentApprovalMode === 'manual' ? '手动审批' : '自动执行' }}</span>
                    </button>

                    <button
                      type="button"
                      class="ka-composer-icon-pill"
                      title="开启新对话"
                      aria-label="开启新对话"
                      @click="startNewAgentSession"
                    >
                      <Icon icon="lucide:plus" width="15" height="15" />
                    </button>
                  </div>

                  <button
                    v-if="isAgentRunning"
                    type="button"
                    class="ka-send-btn is-stop"
                    title="停止生成"
                    @click="stopAgentTurn"
                  >
                    <Icon icon="lucide:square" width="13" height="13" />
                  </button>
                  <button
                    v-else
                    type="button"
                    class="ka-send-btn"
                    :disabled="!agentDraft.trim()"
                    title="发送 (Enter)"
                    @click="submitAgentTurn"
                  >
                    <Icon icon="lucide:arrow-up" width="16" height="16" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Right High-End Tool Execution & Live Stage Panel -->
          <AgentInspector
            :open="agentInspectorOpen && inspectorEntries.length > 0"
            :entries="inspectorEntries"
            :selected-index="agentInspectorIndex"
            :jobs-by-id="agentJobsById"
            :image-model-options="imageModelSelectOptions"
            :video-model-options="videoModelSelectOptions"
            :approval-mode="agentApprovalMode"
            :approving="approvingToolCall"
            :rerunning="rerunningInspectorJob"
            :download-url-fn="downloadHref"
            @close="agentInspectorOpen = false"
            @select="agentInspectorIndex = $event"
            @copy="copyPrompt($event)"
            @toggle-approval-mode="toggleAgentApprovalMode"
            @approve-tool="handleApproveToolCall($event)"
            @rerun="rerunInspectorEntry($event)"
            @open-workbench="openInspectorInWorkbench($event)"
            @preview-image="openGeneratedImage($event)"
            @edit-image="sendJobToImage($event)"
            @to-video="sendJobToVideo($event)"
          />
        </section>

        <!-- ---------- PAGE 2: 图片 (Full 12 docs.klong.lat Aspect Ratios + Custom Dropdowns) ---------- -->
        <section
          v-else-if="activeView === 'create'"
          key="create"
          class="ka-workbench"
          :class="`mobile-pane-${mobileStudioPane}`"
        >
          <div class="ka-mobile-studio-bar">
            <SegmentedTabs
              v-model="mobileStudioPane"
              :options="imageMobilePaneOptions"
              variant="capsule"
              size="sm"
              block
              aria-label="生图视图切换"
            />
          </div>

          <aside class="ka-control-card" aria-label="生图控制栏">
            <div class="ka-field">
              <div class="ka-label">
                <span>画面提示词</span>
                <button type="button" class="ka-link" @click="switchView('prompts')">提示词集 ↗</button>
              </div>
              <textarea
                v-model="form.prompt"
                class="ka-textarea"
                placeholder="描述画面主体、构图、光线与材质，支持拖入或粘贴参考图… (Cmd/Ctrl + Enter 生成)"
                @keydown.meta.enter.prevent="!submitting && (form.prompt.trim() || inputImages.length) && createJob()"
                @keydown.ctrl.enter.prevent="!submitting && (form.prompt.trim() || inputImages.length) && createJob()"
              ></textarea>
            </div>

            <div class="ka-field">
              <div class="ka-label">
                <span>参考图片</span>
                <small style="font-weight: 400; color: var(--st-text-3)">{{ inputImages.length ? `${inputImages.length}/16` : '可选' }}</small>
              </div>
              <input ref="imageFileInput" type="file" accept="image/png,image/jpeg,image/webp" multiple style="display: none" @change="onImageFilePick" />
              <div
                class="ka-ref-grid"
                @dragover.prevent
                @drop.prevent="onImageDrop"
              >
                <div v-for="img in inputImages" :key="img.id" class="ka-ref-tile">
                  <img :src="img.previewUrl" alt="" />
                  <button type="button" class="ka-ref-del" @click="removeInputImage(img.id)">
                    <Icon icon="lucide:x" width="10" height="10" />
                  </button>
                </div>
                <button type="button" class="ka-ref-dash" title="上传或拖入参考图" @click="imageFileInput?.click()">
                  <Icon icon="lucide:plus" width="17" height="17" />
                </button>
              </div>
            </div>

            <div
              v-if="isGptImageModel(form.model) && inputImages.length && !['gif', 'svg'].includes(form.output_format)"
              class="ka-field"
            >
              <div class="ka-label">
                <span>蒙版局部重绘 (Mask)</span>
                <small style="font-weight: 400; color: var(--st-text-3)">透明区域为重绘区，可选</small>
              </div>
              <input ref="maskFileInput" type="file" accept="image/png,image/webp" style="display: none" @change="onMaskFilePick" />
              <div class="ka-ref-grid">
                <div v-if="maskPreviewUrl" class="ka-ref-tile">
                  <img :src="maskPreviewUrl" alt="蒙版" />
                  <button type="button" class="ka-ref-del" @click="clearMaskImage">
                    <Icon icon="lucide:x" width="10" height="10" />
                  </button>
                </div>
                <button v-else type="button" class="ka-ref-dash" title="上传透明 PNG 蒙版图" @click="maskFileInput?.click()">
                  <Icon icon="lucide:plus" width="16" height="16" />
                </button>
              </div>
            </div>

            <div class="ka-field">
              <div class="ka-label"><span>模型</span></div>
              <CustomSelect
                :model-value="resolveScopedModelValue(form.connection_id, form.model, imageModelSelectOptions)"
                :options="imageModelSelectOptions"
                variant="field"
                :unconfigured="!hasAnyReadyKey"
                :placeholder="!hasAnyReadyKey ? '请先配置密钥' : '选择图像模型'"
                search-placeholder="搜索图像模型或分组…"
                empty-text="当前密钥下暂无图像模型"
                show-empty-action
                empty-action-label="添加密钥"
                allow-custom
                :min-menu-width="368"
                @update:model-value="onPickScopedImageModel($event)"
                @intercept="openSettings('connections')"
                @empty-action="openSettings('connections'); startNewConnection()"
              />
            </div>

            <div class="ka-field">
              <div class="ka-label">
                <span>画面比例</span>
                <button
                  type="button"
                  class="ka-link"
                  :style="{ color: activeImageRatio === 'auto' ? 'var(--st-text)' : undefined }"
                  @click="applyQuickRatio('auto')"
                >
                  {{ activeImageRatio === 'auto' ? '当前：自适应' : '设为自适应' }}
                </button>
              </div>
              <div class="ka-ratio-grid cols-4">
                <button
                  v-for="r in officialImageRatios"
                  :key="r"
                  type="button"
                  class="ka-ratio-tile"
                  :class="{ active: activeImageRatio === r }"
                  @click="applyQuickRatio(r)"
                >
                  <span class="ka-ratio-shape" :style="ratioShapeStyle(r)"></span>
                  <span>{{ r }}</span>
                </button>
              </div>
            </div>

            <div class="ka-field">
              <div class="ka-label"><span>清晰度规格</span></div>
              <SegmentedTabs
                :model-value="activeImageResolution"
                :options="imageResolutionTabOptions"
                variant="capsule"
                size="sm"
                block
                aria-label="清晰度规格"
                @update:model-value="applyQuickResolution($event)"
              />
            </div>

            <div v-if="isExactImageModel(form.model)" class="ka-field">
              <div class="ka-label">
                <span>精确像素尺寸</span>
                <small style="font-weight: 400; color: var(--st-text-3)">宽x高</small>
              </div>
              <input v-model="form.size" class="ka-input" placeholder="例如 1920x1080" />
            </div>

            <div class="ka-field-row">
              <div class="ka-field" style="flex: 1; min-width: 0">
                <div class="ka-label"><span>生成张数</span></div>
                <SegmentedTabs
                  v-model="form.count"
                  :options="imageCountTabOptions"
                  variant="capsule"
                  size="sm"
                  block
                  aria-label="生成张数"
                />
              </div>
            </div>

            <div v-if="form.count > 1" class="ka-field">
              <div class="ka-label">
                <span>并发策略</span>
                <small style="font-weight: 400; color: var(--st-text-3)">实际并发 {{ resolveConcurrencyChoice(form.model, form.count, concurrencyMode) }}</small>
              </div>
              <SegmentedTabs
                v-model="concurrencyMode"
                :options="concurrencyModeOptions"
                variant="capsule"
                size="sm"
                block
                aria-label="并发策略"
              />
            </div>

            <div class="ka-field-row">
              <div class="ka-field" style="flex: 1; min-width: 0">
                <div class="ka-label"><span>输出格式</span></div>
                <CustomSelect
                  v-model="form.output_format"
                  :options="outputFormatOptions"
                  variant="field"
                  :searchable="false"
                  :min-menu-width="150"
                />
              </div>

              <div v-if="supportedQualities.length" class="ka-field" style="flex: 1; min-width: 0">
                <div class="ka-label"><span>质量档位</span></div>
                <CustomSelect
                  v-model="form.quality"
                  :options="qualitySelectOptions"
                  variant="field"
                  :searchable="false"
                  :min-menu-width="150"
                />
              </div>
            </div>

            <div v-if="form.output_format === 'gif'" class="ka-field" style="padding: 11px 12px; border-radius: 13px; background: var(--st-inset); border: 1px solid var(--st-border); gap: 9px">
              <div class="ka-label">
                <span>GIF 动图参数</span>
                <button
                  type="button"
                  class="ka-link"
                  :style="{ color: form.gif_only ? 'var(--st-ok)' : 'var(--st-text-3)' }"
                  @click="form.gif_only = !form.gif_only"
                >
                  {{ form.gif_only ? '已开启：仅保留 GIF 动图' : '同时返回静态帧' }}
                </button>
              </div>
              <div class="ka-field-row" style="gap: 8px">
                <div class="ka-field" style="flex: 1; min-width: 0">
                  <div class="ka-label"><small style="color: var(--st-text-3)">总帧数 (建议 2-64)</small></div>
                  <input v-model="form.frame_count" type="number" min="2" max="64" class="ka-input" placeholder="例如 20" />
                </div>
                <div class="ka-field" style="flex: 1; min-width: 0">
                  <div class="ka-label"><small style="color: var(--st-text-3)">单帧间隔 ms (20-2000)</small></div>
                  <input v-model="form.frame_duration_ms" type="number" min="20" max="2000" step="10" class="ka-input" placeholder="例如 200" />
                </div>
              </div>
            </div>

            <div class="ka-field">
              <div class="ka-label"><span>响应交付方式</span></div>
              <SegmentedTabs
                v-model="form.delivery"
                :options="geminiDeliveryOptions"
                variant="capsule"
                size="sm"
                block
                aria-label="交付模式"
              />
            </div>

            <button
              type="button"
              class="ka-btn primary ka-submit-cta"
              :disabled="submitting || (!form.prompt.trim() && !inputImages.length)"
              @click="createJob"
            >
              <Icon v-if="submitting" icon="lucide:loader-circle" class="spin" width="15" height="15" />
              <span>{{ submitting ? `生成中 (${elapsed}s)` : '立即生成' }}</span>
            </button>
          </aside>

          <!-- Right Stage Card -->
          <div class="ka-stage-card">
            <header class="ka-stage-head">
              <div style="display: flex; align-items: center; gap: 8px; min-width: 0; flex-wrap: wrap">
                <template v-if="job">
                  <strong style="max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
                    {{ deriveSmartJobTitle(job.prompt, job.name, 'image') }}
                  </strong>
                  <span class="ka-pill">{{ stageBatchImageCount || job.count || 1 }} 张画作</span>
                  <span v-if="job.connection_name" class="ka-pill">{{ job.connection_name }}</span>
                  <span class="ka-pill">{{ selectedSizeLabel || job.model }}</span>
                  <span v-if="elapsed" class="ka-pill">{{ elapsed }}s</span>
                  <span v-if="['queued', 'running'].includes(job.status)" class="ka-pill">生成中</span>
                  <span v-else-if="stageBatchImageCount > 0 && !visibleBatchFailures.length" class="ka-pill ok">已完成</span>
                  <span v-else-if="stageBatchImageCount > 0 && visibleBatchFailures.length" class="ka-pill">
                    完成 {{ stageBatchImageCount }} 张 / {{ visibleBatchFailures.length }} 张待处理
                  </span>
                </template>
                <template v-else>
                  <strong>画作舞台</strong>
                  <span style="color: var(--st-text-3)">{{ boardImageAssets.length ? `近期 ${boardImageAssets.length} 张作品` : '等待提交任务' }}</span>
                </template>
              </div>

              <div style="display: flex; align-items: center; gap: 8px">
                <StageHistoryPopover
                  :items="imageHistoryItems"
                  :active-id="job?.id || ''"
                  media-type="image"
                  wall-label="近期作品墙"
                  panel-title="图片创作记录"
                  @select="onPickImageHistory"
                  @refill="refillFromImageHistory"
                  @delete="deleteHistoryJobItem"
                  @delete-many="deleteHistoryJobIds"
                />
                <button v-if="job" type="button" class="ka-btn sm" @click="startNewCreation">新建</button>
              </div>
            </header>

            <div class="ka-stage-body">
              <template v-if="job">
                <!-- Whole-batch failure (0 images & not running) -->
                <div
                  v-if="stageBatchImageCount === 0 && !['queued', 'running'].includes(job.status) && visibleBatchFailures.length"
                  class="ka-stage-error-wrap"
                >
                  <div class="ka-stage-error-card">
                    <button
                      type="button"
                      class="ka-slot-err-close"
                      title="关闭报错提示"
                      @click="dismissAllCurrentJobErrors"
                    >
                      <Icon icon="lucide:x" width="14" height="14" />
                    </button>
                    <div class="ka-stage-err-badge">
                      <Icon icon="lucide:triangle-alert" width="18" height="18" />
                    </div>
                    <strong class="ka-stage-err-title">{{ parseFriendlyJobError(visibleBatchFailures[0].error).title }}</strong>
                    <p class="ka-stage-err-desc">{{ parseFriendlyJobError(visibleBatchFailures[0].error).summary }}</p>
                    <details v-if="parseFriendlyJobError(visibleBatchFailures[0].error).hasExtraRaw" class="ka-err-raw-details">
                      <summary>查看接口原始详情</summary>
                      <pre>{{ visibleBatchFailures[0].error }}</pre>
                    </details>
                    <div class="ka-stage-err-actions">
                      <button type="button" class="ka-btn sm primary" :disabled="submitting" @click="createJob">
                        <Icon icon="lucide:rotate-ccw" width="13" height="13" />
                        <span>重新生成</span>
                      </button>
                      <button type="button" class="ka-btn sm danger" @click="deleteCurrentImageJob">
                        <Icon icon="lucide:trash-2" width="13" height="13" />
                        <span>删除此条记录</span>
                      </button>
                      <button type="button" class="ka-btn sm" @click="dismissAllCurrentJobErrors">关闭</button>
                    </div>
                  </div>
                </div>

                <!-- Ordered Left-to-Right Equal-Ratio Batch Grid (Images + Shimmer Skeletons + Slot Error Cards) -->
                <div
                  v-else
                  class="ka-batch-grid"
                  :class="batchGridClass"
                >
                  <template v-for="slot in stageBatchSlots" :key="slot.key">
                    <!-- 1) Completed Image Slot -->
                    <article
                      v-if="slot.kind === 'image' && slot.image"
                      class="ka-art-card is-batch-card"
                      :class="{ 'is-single-hero': stageBatchSlots.length === 1 }"
                      :style="stageBatchSlots.length > 1 ? { aspectRatio: batchCardAspectCss } : undefined"
                    >
                      <div v-if="!isImgLoaded(slot.image.url)" class="ka-img-shimmer" aria-hidden="true"></div>
                      <img
                        v-if="slot.image.url"
                        :src="slot.image.url"
                        alt=""
                        class="ka-progressive-img"
                        :class="{ 'is-loaded': isImgLoaded(slot.image.url) }"
                        style="cursor: zoom-in"
                        @load="markImgLoaded(slot.image.url)"
                        @error="markImgLoaded(slot.image.url)"
                        @click="openGeneratedImage(slot.image)"
                      />
                      <template v-if="slot.image.url">
                        <div class="ka-card-scrim" aria-hidden="true"></div>
                        <div class="ka-hover-dock" @click.stop>
                          <button
                            type="button"
                            class="ka-dock-btn"
                            title="设为参考图继续精修"
                            @click="sendAssetToImage({ id: slot.image.id, name: `结果 ${slot.image.index}`, url: slot.image.url, prompt: job.prompt })"
                          >
                            <Icon icon="lucide:image-plus" width="13" height="13" />
                            <span>参考图</span>
                          </button>
                          <button
                            type="button"
                            class="ka-dock-btn"
                            title="以此图作为首帧生成视频"
                            @click="sendAssetToVideo({ id: slot.image.id, name: `结果 ${slot.image.index}`, url: slot.image.url, remote_url: slot.image.remote_url, prompt: job.prompt })"
                          >
                            <Icon icon="lucide:clapperboard" width="13" height="13" />
                            <span>转视频</span>
                          </button>
                          <span class="ka-dock-sep" aria-hidden="true"></span>
                          <a :href="downloadHref(slot.image.url)" download class="ka-dock-btn" title="下载原图">
                            <Icon icon="lucide:download" width="13" height="13" />
                            <span>下载</span>
                          </a>
                        </div>
                      </template>
                    </article>

                    <!-- 2) Live Rendering Skeleton Slot -->
                    <div
                      v-else-if="slot.kind === 'loading'"
                      class="ka-batch-skeleton-card"
                      :style="{ aspectRatio: batchCardAspectCss }"
                    >
                      <div class="ka-img-shimmer" aria-hidden="true"></div>
                      <div class="ka-skeleton-center">
                        <div class="ka-skeleton-ring">
                          <Icon icon="lucide:loader-circle" class="spin" width="17" height="17" />
                        </div>
                        <strong class="ka-skeleton-title">正在渲染第 {{ slot.displayIndex }} 张</strong>
                        <span class="ka-skeleton-sub">{{ elapsed }}s</span>
                      </div>
                    </div>

                    <!-- 3) Per-Slot Dismissible & Retryable Error Card -->
                    <article
                      v-else-if="slot.kind === 'error' && slot.parsedError"
                      class="ka-slot-error-card"
                      :style="{ aspectRatio: batchCardAspectCss }"
                    >
                      <header class="ka-slot-err-head">
                        <div class="ka-slot-err-badge">
                          <Icon icon="lucide:triangle-alert" width="13.5" height="13.5" />
                          <span>第 {{ slot.displayIndex }} 张未完成</span>
                        </div>
                        <button
                          type="button"
                          class="ka-slot-err-close"
                          title="移除此张报错卡片"
                          @click="dismissBatchFailure(slot.failureKey!)"
                        >
                          <Icon icon="lucide:x" width="13.5" height="13.5" />
                        </button>
                      </header>

                      <div class="ka-slot-err-body">
                        <strong class="ka-slot-err-title">{{ slot.parsedError.title }}</strong>
                        <p class="ka-slot-err-desc">{{ slot.parsedError.summary }}</p>
                      </div>

                      <footer class="ka-slot-err-foot">
                        <button
                          type="button"
                          class="ka-btn sm primary"
                          :disabled="submitting"
                          @click="retryFailedBatchSlot(slot.failureKey!)"
                        >
                          <Icon icon="lucide:rotate-ccw" width="12.5" height="12.5" />
                          <span>补画此张</span>
                        </button>
                        <button
                          type="button"
                          class="ka-btn sm"
                          @click="dismissBatchFailure(slot.failureKey!)"
                        >
                          <span>移除</span>
                        </button>
                      </footer>
                    </article>
                  </template>
                </div>
              </template>

              <!-- Idle Artwork Wall: True Horizontal-First Balanced Masonry -->
              <div v-else-if="boardImageAssets.length" class="ka-true-masonry">
                <div
                  v-for="(col, colIdx) in balancedBoardColumns"
                  :key="colIdx"
                  class="ka-masonry-col"
                >
                  <article
                    v-for="img in col"
                    :key="img.id"
                    class="ka-art-card"
                    :style="img.width && img.height && !isImgLoaded(img.url) ? { aspectRatio: `${img.width} / ${img.height}` } : undefined"
                  >
                    <div v-if="!isImgLoaded(img.url)" class="ka-img-shimmer" aria-hidden="true"></div>
                    <img
                      :src="img.url"
                      :alt="img.name"
                      loading="lazy"
                      class="ka-progressive-img"
                      :class="{ 'is-loaded': isImgLoaded(img.url) }"
                      style="cursor: zoom-in"
                      @load="markImgLoaded(img.url)"
                      @error="markImgLoaded(img.url)"
                      @click="openGalleryImage(img)"
                    />
                    <div class="ka-card-scrim" aria-hidden="true"></div>
                    <div class="ka-hover-dock" @click.stop>
                      <button type="button" class="ka-dock-btn" title="设为参考图继续精修" @click="sendAssetToImage(img)">
                        <Icon icon="lucide:image-plus" width="13" height="13" />
                        <span>参考图</span>
                      </button>
                      <button type="button" class="ka-dock-btn" title="以此图作为首帧生成视频" @click="sendAssetToVideo(img)">
                        <Icon icon="lucide:clapperboard" width="13" height="13" />
                        <span>转视频</span>
                      </button>
                      <span class="ka-dock-sep" aria-hidden="true"></span>
                      <a :href="downloadHref(img.url)" :download="img.name" class="ka-dock-btn" title="下载原图">
                        <Icon icon="lucide:download" width="13" height="13" />
                        <span>下载</span>
                      </a>
                    </div>
                  </article>
                </div>
              </div>

              <div v-else class="ka-stage-placeholder">
                <Icon icon="lucide:sparkles" width="24" height="24" />
                <span>在左侧配置提示词与画面比例后点击「立即生成」</span>
              </div>
            </div>
          </div>
        </section>

        <!-- ---------- PAGE 3: 视频 (Full Model Specs from docs.klong.lat) ---------- -->
        <section
          v-else-if="activeView === 'video'"
          key="video"
          class="ka-workbench"
          :class="`mobile-pane-${mobileStudioPane}`"
        >
          <div class="ka-mobile-studio-bar">
            <SegmentedTabs
              v-model="mobileStudioPane"
              :options="videoMobilePaneOptions"
              variant="capsule"
              size="sm"
              block
              aria-label="视频视图切换"
            />
          </div>

          <aside class="ka-control-card" aria-label="视频控制栏">
            <div class="ka-field">
              <div class="ka-label">
                <span>运镜与动作描述</span>
                <button
                  v-if="(videoForm.model.toLowerCase().includes('seedance') || videoForm.model.toLowerCase() === 'minimax-h3') && (videoReferenceAsset || videoLocalFiles.length)"
                  type="button"
                  class="ka-link"
                  @click="insertVideoRefTag"
                >
                  {{ videoForm.model.toLowerCase() === 'minimax-h3' ? '+ 插入 <Picture 1>' : '+ 插入 @图1' }}
                </button>
              </div>
              <textarea
                v-model="videoForm.prompt"
                class="ka-textarea"
                :placeholder="isGrokSingleFirstFrame ? '描述运镜与动作（Grok 已传单张首帧时可留空直接生成）…' : '描述主体动作、镜头运动（推拉摇移 / 环绕）与光影氛围… (Cmd/Ctrl + Enter 生成)'"
                @keydown.meta.enter.prevent="!videoSubmitting && canSubmitVideo && createVideoJob()"
                @keydown.ctrl.enter.prevent="!videoSubmitting && canSubmitVideo && createVideoJob()"
              ></textarea>
            </div>

            <div class="ka-field-row" style="align-items: flex-start; gap: 12px">
              <div class="ka-field" style="flex: 1; min-width: 0">
                <div class="ka-label">
                  <span>{{ videoLocalFiles.length > 1 ? `参考图 (${videoLocalFiles.length}/${maxVideoRefImages})` : '首帧 / 多参考图' }}</span>
                  <button v-if="boardImageAssets.length" type="button" class="ka-link" @click="videoAssetPickerOpen = !videoAssetPickerOpen">
                    作品选图
                  </button>
                </div>
                <input ref="videoFileInput" type="file" multiple accept="image/png,image/jpeg,image/webp" style="display: none" @change="onVideoFilePick" />
                <div class="ka-ref-grid">
                  <div v-if="videoReferenceAsset" class="ka-ref-tile">
                    <img :src="videoReferenceAsset.url" alt="" />
                    <button type="button" class="ka-ref-del" @click="videoReferenceAsset = null"><Icon icon="lucide:x" width="10" height="10" /></button>
                  </div>
                  <div v-for="vf in videoLocalFiles" :key="vf.id" class="ka-ref-tile">
                    <img :src="vf.previewUrl" :alt="vf.name" />
                    <button type="button" class="ka-ref-del" @click="removeVideoLocalFile(vf.id)"><Icon icon="lucide:x" width="10" height="10" /></button>
                  </div>
                  <button
                    v-if="(videoLocalFiles.length + (videoReferenceAsset ? 1 : 0)) < maxVideoRefImages"
                    type="button"
                    class="ka-ref-dash"
                    :title="`上传首帧或多张参考图（当前模型最多 ${maxVideoRefImages} 张）`"
                    @click="videoFileInput?.click()"
                  >
                    <Icon icon="lucide:plus" width="17" height="17" />
                  </button>
                </div>
              </div>

              <div v-if="currentVideoSpec.supports_last_frame" class="ka-field" style="flex: 1; min-width: 0">
                <div class="ka-label">
                  <span>尾帧控制</span>
                  <small style="font-weight: 400; color: var(--st-text-3)">可选</small>
                </div>
                <input ref="videoLastFrameInput" type="file" accept="image/png,image/jpeg,image/webp" style="display: none" @change="onVideoLastFramePick" />
                <div class="ka-ref-grid">
                  <div v-if="videoLastFramePreview" class="ka-ref-tile">
                    <img :src="videoLastFramePreview" alt="尾帧" />
                    <button type="button" class="ka-ref-del" @click="clearVideoLastFrame"><Icon icon="lucide:x" width="10" height="10" /></button>
                  </div>
                  <button v-else type="button" class="ka-ref-dash" title="上传尾帧过渡图 (last_frame)" @click="videoLastFrameInput?.click()">
                    <Icon icon="lucide:plus" width="17" height="17" />
                  </button>
                </div>
              </div>
            </div>

            <div v-if="videoAssetPickerOpen && boardImageAssets.length" class="ka-ref-grid" style="margin-top: -4px">
              <button
                v-for="img in boardImageAssets.slice(0, 8)"
                :key="img.id"
                type="button"
                class="ka-ref-tile"
                style="width: 46px; height: 46px"
                @click="clearVideoLocalFile(); videoReferenceAsset = img; videoAssetPickerOpen = false"
              >
                <img :src="img.url" alt="" />
              </button>
            </div>

            <div class="ka-field">
              <div class="ka-label"><span>模型</span></div>
              <CustomSelect
                :model-value="resolveScopedModelValue(videoForm.connection_id, videoForm.model, videoModelSelectOptions)"
                :options="videoModelSelectOptions"
                variant="field"
                :unconfigured="!hasAnyReadyKey"
                :placeholder="!hasAnyReadyKey ? '请先配置密钥' : '选择视频模型'"
                search-placeholder="搜索视频模型或分组…"
                empty-text="当前密钥下暂无视频模型"
                show-empty-action
                empty-action-label="添加密钥"
                allow-custom
                :min-menu-width="368"
                @update:model-value="onPickScopedVideoModel($event)"
                @intercept="openSettings('connections')"
                @empty-action="openSettings('connections'); startNewConnection()"
              />
            </div>

            <div v-if="currentVideoSpec.modes.length > 1" class="ka-field">
              <div class="ka-label"><span>创作模式</span></div>
              <SegmentedTabs
                v-model="videoForm.task_mode"
                :options="videoTaskModeOptions"
                variant="capsule"
                size="sm"
                block
                aria-label="视频创作模式"
              />
            </div>

            <div v-if="videoForm.model.toLowerCase() === 'minimax-h3'" class="ka-field">
              <div class="ka-label"><span>镜头戏剧风格</span></div>
              <SegmentedTabs
                v-model="videoForm.style"
                :options="minimaxStyleOptions"
                variant="capsule"
                size="sm"
                block
                aria-label="MiniMax H3 风格"
              />
            </div>

            <div class="ka-field">
              <div class="ka-label"><span>画幅比例</span></div>
              <div class="ka-ratio-grid" :class="currentVideoSpec.ratios.length > 4 ? 'cols-3' : 'cols-4'">
                <button
                  v-for="r in currentVideoSpec.ratios"
                  :key="r"
                  type="button"
                  class="ka-ratio-tile"
                  :class="{ active: videoForm.aspect_ratio === r }"
                  @click="videoForm.aspect_ratio = r"
                >
                  <span class="ka-ratio-shape" :style="ratioShapeStyle(r)"></span>
                  <span>{{ r }}</span>
                </button>
              </div>
            </div>

            <div class="ka-field">
              <div class="ka-label">
                <span>视频清晰度</span>
                <small
                  v-if="videoForm.model.toLowerCase() === 'grok-imagine-video-1.5' && (videoLastFramePreview || (videoLocalFiles.length + (videoReferenceAsset ? 1 : 0)) > 1)"
                  style="font-weight: 400; color: var(--st-text-3)"
                >
                  首尾帧/多参考最高 720p
                </small>
              </div>
              <SegmentedTabs
                v-model="videoForm.resolution"
                :options="videoResolutionTabOptions"
                variant="capsule"
                size="sm"
                block
                aria-label="视频清晰度"
              />
            </div>

            <div class="ka-field">
              <div class="ka-label">
                <span>镜头时长</span>
                <div style="display: inline-flex; align-items: center; gap: 5px; font-weight: 400; color: var(--st-text-3)">
                  <input
                    v-model.number="videoForm.seconds"
                    type="number"
                    :min="currentVideoSpec.min_seconds"
                    :max="currentVideoSpec.max_seconds"
                    class="ka-input"
                    style="width: 54px; height: 24px; padding: 0 6px; font-size: 12px; text-align: center"
                    @change="videoForm.seconds = Math.max(currentVideoSpec.min_seconds, Math.min(currentVideoSpec.max_seconds, Math.round(Number(videoForm.seconds) || currentVideoSpec.default_seconds)))"
                  />
                  <small>秒 ({{ currentVideoSpec.min_seconds }}-{{ currentVideoSpec.max_seconds }}s)</small>
                </div>
              </div>
              <SegmentedTabs
                :model-value="availableVideoSeconds.includes(Number(videoForm.seconds)) ? Number(videoForm.seconds) : 0"
                :options="videoSecondsTabOptions"
                variant="capsule"
                size="sm"
                block
                aria-label="镜头时长"
                @update:model-value="Number($event) > 0 && (videoForm.seconds = Number($event))"
              />
            </div>

            <button
              type="button"
              class="ka-btn primary ka-submit-cta"
              :disabled="videoSubmitting || !canSubmitVideo"
              @click="createVideoJob"
            >
              <Icon v-if="videoSubmitting" icon="lucide:loader-circle" class="spin" width="15" height="15" />
              <span>
                {{
                  videoSubmitting
                    ? (extractJobProgressPercent(videoJob) > 0
                        ? `云端渲染 ${extractJobProgressPercent(videoJob)}% (${videoElapsed}s)`
                        : `异步渲染中 (${videoElapsed}s)`)
                    : '生成视频'
                }}
              </span>
            </button>
          </aside>

          <div class="ka-stage-card">
            <header class="ka-stage-head">
              <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
                <strong style="max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
                  {{ videoJob ? deriveSmartJobTitle(videoJob.prompt, videoJob.name, 'video') : '视频放映舞台' }}
                </strong>
                <span v-if="videoJob" class="ka-pill">{{ videoJob.model }}</span>
                <span class="ka-pill">{{ videoForm.resolution }} / {{ videoForm.aspect_ratio }} / {{ videoForm.seconds }}s</span>
                <span v-if="videoJob?.status === 'completed'" class="ka-pill ok">已完成</span>
              </div>

              <div style="display: flex; align-items: center; gap: 8px">
                <StageHistoryPopover
                  :items="videoHistoryItems"
                  :active-id="videoJob?.id || ''"
                  media-type="video"
                  wall-label="近期样片墙"
                  panel-title="视频创作记录"
                  @select="onPickVideoHistory"
                  @refill="refillFromVideoHistory"
                  @delete="deleteHistoryJobItem"
                  @delete-many="deleteHistoryJobIds"
                />
                <a v-if="videoDownloadUrl" :href="videoDownloadUrl" download class="ka-btn sm primary">下载 MP4</a>
                <button v-if="videoJob" type="button" class="ka-btn sm" @click="resetVideoCreation">新建</button>
              </div>
            </header>

            <div class="ka-stage-body" :style="{ display: 'flex', flexDirection: 'column', gap: '18px', justifyContent: boardVideoAssets.length ? 'flex-start' : 'center' }">
              <div class="ka-video-theater">
                <video
                  v-if="videoJob?.result?.videos?.[0]?.url"
                  :src="videoJob.result.videos[0].url"
                  controls
                  autoplay
                  loop
                  playsinline
                  style="width: 100%; height: 100%; object-fit: contain"
                ></video>
                <div v-else-if="videoJob && ['queued', 'running'].includes(videoJob.status)" style="display: grid; gap: 10px; place-items: center; color: var(--st-text-2); font-size: 13px; width: min(280px, 84%)">
                  <Icon icon="lucide:loader-circle" class="spin" width="22" height="22" />
                  <span>
                    云端正在渲染视频
                    <template v-if="extractJobProgressPercent(videoJob) > 0">
                      {{ extractJobProgressPercent(videoJob) }}%
                    </template>
                    ({{ videoElapsed }}s)
                  </span>
                  <div class="ka-shimmer-track">
                    <div
                      v-if="extractJobProgressPercent(videoJob) > 0"
                      class="ka-progress-fill"
                      :style="{ width: `${Math.max(5, extractJobProgressPercent(videoJob))}%` }"
                    ></div>
                    <div v-else class="ka-shimmer-bar"></div>
                  </div>
                </div>
                <div v-else-if="videoJob?.error" class="ka-stage-error-card is-compact">
                  <button
                    type="button"
                    class="ka-slot-err-close"
                    title="关闭报错提示"
                    @click="videoJob = null"
                  >
                    <Icon icon="lucide:x" width="14" height="14" />
                  </button>
                  <div class="ka-stage-err-badge">
                    <Icon icon="lucide:triangle-alert" width="17" height="17" />
                  </div>
                  <strong class="ka-stage-err-title">{{ parseFriendlyJobError(videoJob.error).title }}</strong>
                  <p class="ka-stage-err-desc">{{ parseFriendlyJobError(videoJob.error).summary }}</p>
                  <div class="ka-stage-err-actions">
                    <button type="button" class="ka-btn sm primary" :disabled="videoSubmitting" @click="createVideoJob">
                      <Icon icon="lucide:rotate-ccw" width="13" height="13" />
                      <span>重新生成</span>
                    </button>
                    <button type="button" class="ka-btn sm danger" @click="deleteCurrentVideoJob">
                      <Icon icon="lucide:trash-2" width="13" height="13" />
                      <span>删除此条记录</span>
                    </button>
                    <button type="button" class="ka-btn sm" @click="videoJob = null">关闭</button>
                  </div>
                </div>
                <div v-else style="display: grid; gap: 8px; place-items: center; color: var(--st-text-3); font-size: 12.5px">
                  <Icon icon="lucide:clapperboard" width="24" height="24" />
                  <span>提交运镜提示词或首帧图像后在此预览播放</span>
                </div>
              </div>

              <div v-if="boardVideoAssets.length">
                <div style="font-size: 12px; color: var(--st-text-3); margin-bottom: 10px">近期生成样片</div>
                <div class="ka-video-samples-grid">
                  <article v-for="vid in boardVideoAssets" :key="vid.id" class="ka-art-card" style="margin-bottom: 0; cursor: pointer" @click="openGalleryImage(vid)">
                    <video :src="vid.url" muted loop playsinline preload="auto" style="aspect-ratio: 16 / 9; object-fit: cover" @loadeddata="primeVideoThumb" @mouseenter="($event.target as HTMLVideoElement).play()" @mouseleave="($event.target as HTMLVideoElement).pause()"></video>
                    <div class="ka-card-scrim" aria-hidden="true"></div>
                    <div class="ka-hover-dock" @click.stop>
                      <button type="button" class="ka-dock-btn" title="带入左侧复用该视频提示词" @click="reuseVideoAssetPrompt(vid)">
                        <Icon icon="lucide:sparkles" width="13" height="13" />
                        <span>同款词</span>
                      </button>
                      <span class="ka-dock-sep" aria-hidden="true"></span>
                      <a :href="downloadHref(vid.url)" :download="vid.name" class="ka-dock-btn" title="下载视频">
                        <Icon icon="lucide:download" width="13" height="13" />
                        <span>下载</span>
                      </a>
                    </div>
                  </article>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- ---------- PAGE 4: 提示词集 (Custom Category Dropdown + Rounded Cards) ---------- -->
        <section v-else-if="activeView === 'prompts'" key="prompts" class="ka-hub-page">
          <div class="ka-hub-inner">
            <div class="ka-search-row">
              <div class="ka-search-input-wrap">
                <Icon icon="lucide:search" width="15" height="15" style="color: var(--st-text-3)" />
                <input v-model="filters.keyword" type="search" placeholder="搜索标题、提示词内容或风格标签…" />
                <button v-if="hasFilters" type="button" class="ka-link" @click="clearFilters">清除</button>
              </div>

              <div style="display: flex; align-items: center; gap: 8px">
                <CustomSelect
                  v-if="categories.length"
                  v-model="filters.category"
                  :options="promptCategoryOptions"
                  variant="field"
                  placeholder="全部分类"
                  search-placeholder="筛选分类…"
                  :min-menu-width="190"
                  style="width: 176px"
                />
                <button type="button" class="ka-btn" style="height: 38px" :disabled="library.syncing" @click="refreshAll">
                  <Icon icon="lucide:refresh-cw" :class="{ spin: library.syncing }" width="13" height="13" />同步词库
                </button>
              </div>
            </div>

            <div class="ka-chip-row">
              <button type="button" class="ka-filter-pill" :class="{ active: filters.source === 'all' }" @click="browseSource('all')">
                全部 ({{ library.prompt_count.toLocaleString() }})
              </button>
              <button
                v-for="src in library.sources"
                :key="src.id"
                type="button"
                class="ka-filter-pill"
                :class="{ active: filters.source === src.id }"
                @click="browseSource(src.id)"
              >
                <span>{{ sourceShortName(src) }}</span>
                <span style="opacity: 0.65">{{ src.count || 0 }}</span>
              </button>
            </div>

            <div v-if="prompts.length" class="ka-true-masonry">
              <div
                v-for="(col, colIdx) in balancedPromptColumns"
                :key="colIdx"
                class="ka-masonry-col"
              >
                <article v-for="item in col" :key="item.id" class="ka-art-card" @click="openPromptDetail(item)">
                  <template v-if="preview(item)">
                    <div v-if="!isImgLoaded(preview(item))" class="ka-img-shimmer is-prompt-thumb" aria-hidden="true"></div>
                    <img
                      :src="preview(item)"
                      :alt="item.title"
                      referrerpolicy="no-referrer"
                      loading="lazy"
                      class="ka-progressive-img"
                      :class="{ 'is-loaded': isImgLoaded(preview(item)) }"
                      @load="markImgLoaded(preview(item))"
                      @error="onPreviewError(item); markImgLoaded(preview(item))"
                    />
                  </template>
                  <div v-else style="padding: 16px; font-size: 12px; color: var(--st-text-2); line-height: 1.55">
                    {{ item.prompt.slice(0, 120) }}…
                  </div>
                  <div style="padding: 11px 13px; display: flex; align-items: center; justify-content: space-between; gap: 8px">
                    <strong style="font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ item.title }}</strong>
                    <button type="button" class="ka-btn sm" style="height: 25px; padding: 0 10px; font-size: 11px" @click.stop="applyPromptToImage(item)">做同款</button>
                  </div>
                </article>
              </div>
            </div>

            <div ref="loadSentinel" style="text-align: center; padding: 18px 0; font-size: 12px; color: var(--st-text-3)">
              <span v-if="loadingPrompts"><Icon icon="lucide:loader-circle" class="spin" width="14" height="14" /> 正在加载更多提示词…</span>
            </div>
          </div>
        </section>

        <!-- ---------- PAGE 5: 作品归档 (Capsule Media Switcher + Custom Sort Select) ---------- -->
        <section v-else key="gallery" ref="stageScrollEl" class="ka-hub-page">
          <div class="ka-hub-inner">
            <div class="ka-search-row">
              <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap">
                <SegmentedTabs
                  :model-value="galleryMediaType"
                  :options="galleryMediaTabOptions"
                  variant="capsule"
                  size="sm"
                  aria-label="作品筛选"
                  @update:model-value="setGalleryMediaType($event)"
                />

                <div class="ka-search-input-wrap" style="height: 36px; min-width: 220px">
                  <Icon icon="lucide:search" width="14" height="14" style="color: var(--st-text-3)" />
                  <input v-model="galleryKeyword" type="search" placeholder="搜索文件名或模型…" />
                </div>

                <CustomSelect
                  v-model="gallerySort"
                  :options="gallerySortOptions"
                  variant="compact"
                  :searchable="false"
                  :min-menu-width="150"
                  @update:model-value="resetGallery(1)"
                />
              </div>

              <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
                <button type="button" class="ka-btn sm" @click="toggleGalleryPage">{{ galleryPageSelected ? '取消全选' : '全选本页' }}</button>
                <button v-if="gallerySelectionCount" type="button" class="ka-btn sm primary" :disabled="galleryActionBusy" @click="downloadGalleryArchive">打包 ZIP ({{ gallerySelectionCount }})</button>
                <button v-if="gallerySelectionCount" type="button" class="ka-btn sm danger" :disabled="galleryActionBusy" @click="runGalleryAction('delete')">删除 ({{ gallerySelectionCount }})</button>
                <button v-if="runtimeMode === 'local'" type="button" class="ka-btn sm" @click="openStorageFolder">打开目录</button>
              </div>
            </div>

            <div v-if="galleryItems.length" class="ka-gallery-grid">
              <article v-for="item in galleryItems" :key="item.id" class="ka-art-card" style="margin-bottom: 0">
                <div style="aspect-ratio: 4 / 3; overflow: hidden; background: var(--st-inset); position: relative; cursor: pointer" @click="openGalleryImage(item)">
                  <button
                    type="button"
                    class="ka-gallery-check"
                    :class="{ checked: isGallerySelected(item.id) }"
                    @click.stop="toggleGalleryItem(item.id)"
                  >
                    <Icon v-if="isGallerySelected(item.id)" icon="lucide:check" width="13" height="13" />
                  </button>
                  <video v-if="item.media_type === 'video'" :src="item.url" muted loop playsinline preload="auto" style="width: 100%; height: 100%; object-fit: cover" @loadeddata="primeVideoThumb" @mouseenter="($event.target as HTMLVideoElement).play()" @mouseleave="($event.target as HTMLVideoElement).pause()"></video>
                  <img v-else :src="item.url" :alt="item.name" loading="lazy" style="width: 100%; height: 100%; object-fit: cover" />
                </div>
                <div style="padding: 11px 13px; display: flex; align-items: center; justify-content: space-between; gap: 6px">
                  <span style="font-size: 12px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ item.name }}</span>
                  <div v-if="item.media_type !== 'video'" style="display: flex; gap: 4px; flex-shrink: 0">
                    <button type="button" class="ka-btn sm" style="height: 24px; padding: 0 9px; font-size: 11px" @click="sendAssetToImage(item)">改图</button>
                    <button type="button" class="ka-btn sm" style="height: 24px; padding: 0 9px; font-size: 11px" @click="sendAssetToVideo(item)">转视频</button>
                  </div>
                  <span v-else class="ka-pill">MP4</span>
                </div>
              </article>
            </div>

            <div v-else-if="!loadingGallery" style="padding: 64px 20px; text-align: center; color: var(--st-text-3); font-size: 13px">
              当前暂无归档作品
            </div>

            <div v-if="galleryPageCount > 1" style="display: flex; justify-content: center; align-items: center; gap: 8px; margin-top: 12px">
              <button type="button" class="ka-btn sm" :disabled="galleryPage <= 1" @click="goGalleryPage(galleryPage - 1)">上一页</button>
              <span class="ka-pill">{{ galleryPage }} / {{ galleryPageCount }}</span>
              <button type="button" class="ka-btn sm" :disabled="galleryPage >= galleryPageCount" @click="goGalleryPage(galleryPage + 1)">下一页</button>
            </div>
          </div>
        </section>
      </Transition>
    </main>

    <!-- Native Mobile Fixed Bottom Tab Bar (<= 768px) -->
    <nav class="ka-mobile-tabbar" aria-label="移动端主导航">
      <button
        v-for="item in mobileNavItems"
        :key="item.value"
        type="button"
        class="ka-mobile-tab"
        :class="{ active: activeView === item.value }"
        @click="switchView(item.value)"
      >
        <Icon :icon="item.icon" width="19" height="19" />
        <span>{{ item.shortLabel }}</span>
      </button>
    </nav>

    <!-- ==================== MODALS ==================== -->
    <SettingsModal
      :open="connectionOpen"
      :section="settingsSection"
      :runtime-mode="runtimeMode"
      :app-version="appVersion"
      :connections="connections"
      :editing-connection-id="editingConnectionId"
      :editing-connection="editingConnection"
      :connection-form="connectionForm"
      :testing-connection="testingConnection"
      :saving-connection="savingConnection"
      :synced-counts="syncedCounts"
      :storage-status="storageStatus"
      :storage-draft-path="storageDraftPath"
      :storage-busy="storageBusy"
      :request-timeout="requestTimeout"
      :network-retries="networkRetries"
      :update-status="updateStatus"
      :update-available="updateAvailable"
      :updating-system="updatingSystem"
      :format-bytes-fn="formatBytes"
      @close="closeConnection"
      @update:section="settingsSection = $event"
      @new-connection="startNewConnection"
      @select-connection="selectConnectionEditor"
      @delete-connection="deleteConnection"
      @update-form="Object.assign(connectionForm, $event)"
      @test-connection="testConnection"
      @save-connection="saveConnection"
      @update:storage-draft-path="storageDraftPath = $event"
      @pick-folder="chooseStorageFolder"
      @open-folder="openStorageFolder"
      @reset-folder="resetStorageFolder"
      @save-folder="saveStorageFolder"
      @persist-browser="persistBrowserStorage"
      @clear-browser="clearBrowserWorkspace"
      @update:request-timeout="setRequestTimeout($event)"
      @update:network-retries="setNetworkRetries($event)"
      @check-updates="checkForUpdates(true)"
      @run-update="runOneClickUpdate"
    />

    <!-- Lightbox Media Viewer -->
    <Transition name="ka-dialog">
      <div v-if="selectedImage" class="ka-backdrop" @mousedown.self="closeImageViewer">
        <section class="ka-lightbox" role="dialog" aria-modal="true" aria-label="检视作品">
          <div class="ka-lightbox-stage">
            <video v-if="selectedImage.media_type === 'video'" :src="selectedImage.url" controls autoplay loop></video>
            <img v-else :src="selectedImage.url" :alt="selectedImage.name" referrerpolicy="no-referrer" />
          </div>

          <aside class="ka-lightbox-aside">
            <div class="ka-lightbox-head">
              <strong>{{ selectedImage.name }}</strong>
              <button type="button" class="ka-icon-btn" style="width: 28px; height: 28px; flex-shrink: 0" @click="closeImageViewer"><Icon icon="lucide:x" width="15" height="15" /></button>
            </div>

            <div v-if="selectedImage.model || pixelDimensions(selectedImage) || selectedImage.bytes" class="ka-lightbox-meta">
              <span v-if="selectedImage.model" class="ka-pill">{{ selectedImage.model }}</span>
              <span v-if="pixelDimensions(selectedImage)" class="ka-pill">{{ pixelDimensions(selectedImage) }}</span>
              <span v-if="selectedImage.bytes" class="ka-pill">{{ formatBytes(selectedImage.bytes) }}</span>
            </div>

            <div v-if="selectedImage.prompt" class="ka-lightbox-prompt-field">
              <div class="ka-label">
                <span>提示词</span>
                <button type="button" class="ka-link" @click="copyPrompt(selectedImage.prompt)">复制</button>
              </div>
              <div
                class="ka-lightbox-prompt-box"
                :class="{ 'is-code': selectedPromptView.isStructured }"
                v-html="selectedPromptView.html"
              ></div>
            </div>

            <div class="ka-lightbox-foot">
              <template v-if="selectedImage.media_type !== 'video'">
                <div v-if="imageViewerSource === 'gallery'" style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">
                  <button type="button" class="ka-btn" @click="sendAssetToImage(selectedImage)">
                    <Icon icon="lucide:image-plus" width="14" height="14" />设为参考图
                  </button>
                  <button type="button" class="ka-btn" @click="sendAssetToVideo(selectedImage)">
                    <Icon icon="lucide:clapperboard" width="14" height="14" />首帧转视频
                  </button>
                </div>
                <button v-else type="button" class="ka-btn primary" @click="applyPromptFromViewer()">
                  <Icon icon="lucide:sparkles" width="14" height="14" />带入图片做同款
                </button>
              </template>
              <div v-if="imageViewerSource === 'gallery'" style="display: flex; gap: 8px">
                <a :href="viewerDownloadUrl" :download="selectedImage.name" class="ka-btn primary" style="flex: 1">
                  <Icon icon="lucide:download" width="14" height="14" />下载原文件
                </a>
                <button type="button" class="ka-btn danger" title="删除作品" @click="runGalleryAction('delete', selectedImage.id)">
                  <Icon icon="lucide:trash-2" width="14" height="14" />删除
                </button>
              </div>
            </div>
          </aside>
        </section>
      </div>
    </Transition>

    <!-- Native CLI Agent Setup & One-Click Send-to-AI Auto-Config Modal -->
    <Transition name="ka-dialog">
      <div v-if="agentSetupOpen" class="ka-backdrop" @mousedown.self="agentSetupOpen = false">
        <section class="ka-modal ka-modal-compact" role="dialog" aria-modal="true" aria-label="本地智能体连接与 AI 自动配置">
          <header class="ka-modal-head">
            <div style="display: flex; align-items: center; gap: 8px">
              <strong style="font-size: 15px">本地智能体连接与 AI 自动配置</strong>
              <span v-if="selectedSetupRuntime" class="ka-pill" :class="{ ok: selectedSetupRuntime.available }">
                {{ selectedSetupRuntime.available ? '已就绪' : (selectedSetupRuntime.badge || '待连接') }}
              </span>
            </div>
            <button type="button" class="ka-icon-btn" @click="agentSetupOpen = false">
              <Icon icon="lucide:x" width="15" height="15" />
            </button>
          </header>

          <div class="ka-modal-tabs-wrap">
            <SegmentedTabs
              :model-value="agentSetupTab"
              :options="agentSetupTabOptions"
              full-width
              @update:model-value="onSwitchAgentSetupTab($event)"
            />
          </div>

          <form class="ka-modal-main" @submit.prevent="saveAndDetectCliEngine">
            <!-- Featured Card: One-Click Copy Prompt to Send to AI -->
            <div class="ka-ai-setup-card">
              <div class="ka-ai-setup-head">
                <div class="ka-ai-setup-title">
                  <Icon icon="lucide:wand-sparkles" width="15" height="15" />
                  <span>一键复制文案，发给你的 AI 自动配好</span>
                </div>
                <button
                  type="button"
                  class="ka-btn sm primary"
                  @click="copyAiSetupPrompt"
                >
                  <Icon :icon="copiedSetupPrompt ? 'lucide:check' : 'lucide:copy'" width="13" height="13" />
                  <span>{{ copiedSetupPrompt ? '已复制！去粘贴发给 AI' : '复制文案发给 AI' }}</span>
                </button>
              </div>
              <p class="ka-ai-setup-desc">
                {{
                  runtimeMode === 'browser'
                    ? '当前为云端多用户网页版，已内置「小恐龙 Agent」（配置含对话模型的分组密钥即可对话与调度生图/视频）。如需连接你个人电脑上的 Codex、Claude Code 或 Antigravity，请将下方文案粘贴发给本地 AI 助手即可一键拉起桌面版：'
                    : '无需手动敲命令或找目录——把下方指令直接粘贴发给 Antigravity、Codex 或 Claude Code 对话框，AI 会自动帮你装好桥接器并挂载小恐龙生图与视频 Skill。'
                }}
              </p>
              <pre class="ka-ai-setup-pre">{{ currentSetupPromptText }}</pre>
            </div>

            <!-- Overview Tab: All Local Engines Status -->
            <div v-if="agentSetupTab === 'all'" class="ka-setup-runtime-list">
              <div
                v-for="rt in localCliRuntimes"
                :key="rt.id"
                class="ka-setup-runtime-row"
              >
                <div style="display: flex; flex-direction: column; gap: 3px; min-width: 0">
                  <div style="display: flex; align-items: center; gap: 7px">
                    <strong style="font-size: 13px">{{ rt.name }}</strong>
                    <span class="ka-pill" :class="{ ok: rt.available }">
                      {{ rt.available ? '已就绪' : (rt.badge || '待连接') }}
                    </span>
                    <span v-if="rt.available && rt.default_model" style="font-size: 11.5px; color: var(--st-text-3); font-family: ui-monospace, SFMono-Regular, Menlo, monospace">
                      默认 {{ rt.default_model }}
                    </span>
                  </div>
                  <span style="font-size: 11.5px; color: var(--st-text-3)">
                    {{ rt.available ? '支持工作台内直接切换模型与思考档位' : '复制上方文案发给 AI，或切到对应标签一键安装' }}
                  </span>
                </div>
                <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0">
                  <button
                    v-if="rt.available && agentEngine !== rt.id"
                    type="button"
                    class="ka-btn sm primary"
                    @click="onPickAgentEngine(String(rt.id)); agentSetupOpen = false"
                  >
                    切换使用
                  </button>
                  <button
                    type="button"
                    class="ka-btn sm"
                    @click="onSwitchAgentSetupTab(rt.id as AgentSetupTabId)"
                  >
                    {{ rt.available ? '路径设置' : '单独配置' }}
                  </button>
                </div>
              </div>
            </div>

            <!-- Specific Engine Tab: Desktop Note + Custom Path / Auto Install -->
            <template v-else-if="selectedSetupRuntime">
              <div
                v-if="selectedSetupRuntime.desktop_note"
                style="padding: 10px 13px; border-radius: 12px; background: var(--st-inset); border: 1px solid var(--st-border); font-size: 12px; color: var(--st-text-2); line-height: 1.6"
              >
                {{ selectedSetupRuntime.desktop_note }}
              </div>

              <div v-if="runtimeMode === 'local'" class="ka-field">
                <label class="ka-label">
                  <span>自定义可执行文件路径</span>
                  <small style="font-weight: 400; color: var(--st-text-3)">可选，安装在非标准目录时填写</small>
                </label>
                <input
                  v-model="cliCustomPathDraft"
                  class="ka-input"
                  :placeholder="`例如 ~/.local/bin/${selectedSetupRuntime.id === 'claude' ? 'claude' : selectedSetupRuntime.id}`"
                />
              </div>
            </template>

            <div class="ka-modal-foot" style="justify-content: flex-end; flex-wrap: wrap">
              <button type="button" class="ka-btn" :disabled="probingCliRuntimes || installingCliRuntime" @click="agentSetupOpen = false">关闭</button>
              <template v-if="runtimeMode === 'local' && agentSetupTab === 'all'">
                <button
                  type="button"
                  class="ka-btn primary"
                  :disabled="probingCliRuntimes"
                  @click="refreshAllCliRuntimes"
                >
                  <Icon :icon="probingCliRuntimes ? 'lucide:loader-circle' : 'lucide:refresh-cw'" :class="{ spin: probingCliRuntimes }" width="13" height="13" />
                  <span>{{ probingCliRuntimes ? '正在检测…' : '重新检测全部智能体' }}</span>
                </button>
              </template>
              <template v-else-if="runtimeMode === 'local' && selectedSetupRuntime">
                <button
                  type="submit"
                  class="ka-btn"
                  :class="{ primary: selectedSetupRuntime.available && !cliCustomPathDraft.trim() }"
                  :disabled="probingCliRuntimes || installingCliRuntime"
                >
                  <Icon :icon="probingCliRuntimes ? 'lucide:loader-circle' : 'lucide:refresh-cw'" :class="{ spin: probingCliRuntimes }" width="13" height="13" />
                  <span>{{ probingCliRuntimes ? '正在检测…' : (cliCustomPathDraft.trim() ? '保存路径并重测' : '重新检测') }}</span>
                </button>
                <button
                  v-if="!selectedSetupRuntime.available && selectedSetupRuntime.can_auto_install"
                  type="button"
                  class="ka-btn primary"
                  :disabled="installingCliRuntime || probingCliRuntimes"
                  @click="installAndConnectCliEngine"
                >
                  <Icon :icon="installingCliRuntime ? 'lucide:loader-circle' : 'lucide:download'" :class="{ spin: installingCliRuntime }" width="14" height="14" />
                  <span>{{ installingCliRuntime ? '正在自动安装桥接器…' : '工作台直接自动安装' }}</span>
                </button>
                <button
                  v-else-if="selectedSetupRuntime.available && agentEngine !== selectedSetupRuntime.id"
                  type="button"
                  class="ka-btn primary"
                  @click="onPickAgentEngine(String(selectedSetupRuntime.id)); agentSetupOpen = false"
                >
                  <span>切换至 {{ selectedSetupRuntime.name }}</span>
                </button>
              </template>
            </div>
          </form>
        </section>
      </div>
    </Transition>

    <!-- Confirmation Dialog -->
    <Transition name="ka-dialog">
      <div v-if="confirmation" class="ka-backdrop" @mousedown.self="resolveConfirmation(false)">
        <section class="ka-modal" style="width: min(400px, 92vw); height: auto; padding: 22px; gap: 14px" role="alertdialog" aria-modal="true">
          <strong style="font-size: 15px">{{ confirmation.title }}</strong>
          <p style="margin: 0; font-size: 13px; color: var(--st-text-2); line-height: 1.6">{{ confirmation.message }}</p>
          <div style="display: flex; justify-content: flex-end; gap: 8px">
            <button type="button" class="ka-btn" @click="resolveConfirmation(false)">{{ confirmation.cancelLabel }}</button>
            <button type="button" class="ka-btn" :class="confirmation.tone === 'danger' ? 'danger' : 'primary'" @click="resolveConfirmation(true)">{{ confirmation.confirmLabel }}</button>
          </div>
        </section>
      </div>
    </Transition>

    <!-- Unified Sonner-Style Toaster -->
    <TransitionGroup name="ka-toast" tag="div" class="ka-toaster" aria-live="polite">
      <div
        v-for="item in toasts"
        :key="item.id"
        class="ka-toast-item"
        :class="`tone-${item.type}`"
        role="status"
        @click="removeToast(item.id)"
      >
        <Icon
          :icon="item.type === 'success' ? 'lucide:circle-check' : item.type === 'warning' ? 'lucide:triangle-alert' : item.type === 'error' ? 'lucide:circle-x' : 'lucide:info'"
          width="16"
          height="16"
          class="ka-toast-icon"
        />
        <span class="ka-toast-text">{{ item.message }}</span>
      </div>
    </TransitionGroup>
  </div>
</template>

<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import packageInfo from '../package.json'
import AgentInspector, { type InspectorEntry } from './components/AgentInspector.vue'
import CustomSelect, { type SelectOption } from './components/CustomSelect.vue'
import SegmentedTabs, { type TabOption } from './components/SegmentedTabs.vue'
import { account, accountStorageKey, isPlatformId } from './platform'
defineEmits<{ (e: 'open-account'): void }>()
import SettingsModal from './components/SettingsModal.vue'
import StageHistoryPopover, { type HistoryRecordItem } from './components/StageHistoryPopover.vue'
import {
  getCatalogModel,
  imageModelProtocol,
  isExactImageModel,
  isGptImage26Model,
  isGptImageModel,
  isNanoBananaModel,
  modelQualityOptions,
  normalizeNanoBananaSize,
  updateDynamicModelCatalog,
  videoModelSpec,
  type CatalogModelEntry,
} from './imageModels'
import {
  IMAGE_RATIOS,
  IMAGE_RESOLUTIONS,
  IMAGE_SIZE_PRESETS,
  constrainImageSizeValue,
  geminiImageSizePixels,
  imageSizeLabel,
  imageSizePreset,
  type ImageRatio,
  type ImageResolution,
} from './imageSizes'
import { createStudioRuntime, deriveSmartJobTitle, type RuntimeMode, type StudioRuntime } from './studioRuntime'
import { extractActiveThinkingHeadline, renderMarkdownHtml, renderPromptPreviewHtml, renderThinkingHtml } from './markdown'
import { compareVersions, fetchLatestStudioVersion } from './updateChecker'

type ToastTone = 'success' | 'info' | 'warning' | 'error'
type ToastEntry = { id: string; type: ToastTone; message: string }
type Prompt = {
  id: string
  title: string
  prompt: string
  preview?: string
  category?: string
  source_id?: string
  source_name?: string
  image_model?: string
}

type Job = Record<string, any>
type JobSummary = {
  id: string
  media_type?: 'image' | 'video'
  name: string
  status: string
  created_at: string
  updated_at?: string
  model: string
  prompt?: string
  count: number
  concurrency: number
  succeeded?: number
  failed?: number
  thumbnail_url?: string
  video_url?: string
  error?: string
}

type GalleryItem = {
  id: string
  media_type?: 'image' | 'video'
  name: string
  bytes: number
  created_at: string
  url: string
  remote_url?: string
  prompt?: string
  model?: string
  width?: number
  height?: number
}

type ConnectionProfile = {
  id: string
  name: string
  base_url: string
  default_model: string
  models: string[]
  video_models?: string[]
  chat_models?: string[]
  all_models?: string[]
  detected_groups?: string[]
  m2a_protocol?: boolean
  key_configured: boolean
  key_source: 'environment' | 'secure_storage' | 'session' | 'browser' | 'none'
  key_hint: string
  persistent_secret_storage: boolean
  readonly: boolean
}

type SettingsTab = 'connections' | 'storage' | 'updates'
type WorkspaceView = 'agent' | 'create' | 'video' | 'prompts' | 'gallery'
type ColorTheme = 'light' | 'dark'
type ReferenceImage = { id: string; file: File; previewUrl: string; name?: string }
type ConfirmationOptions = {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'neutral' | 'danger'
}

const PAGE_SIZE = 28
const MAX_INPUT_IMAGES = 16
const MAX_INPUT_BYTES = 20 * 1024 * 1024
const INPUT_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])
const appVersion = packageInfo.version
const updateCheckUrl = 'https://api.github.com/repos/yukkcat/klong-studio/tags?per_page=20'
const rawPkgCheckUrl = 'https://raw.githubusercontent.com/yukkcat/klong-studio/main/skills/klong-image/web/package.json'
const updateCacheKey = 'klong-prompt-studio-update-check-v1'
const updateCacheMaxAge = 12 * 60 * 60 * 1000
const themeStorageKey = 'klong-studio-theme-v2'
const sidebarStorageKey = accountStorageKey('klong-studio-agent-sidebar-v1')
const approvalStorageKey = accountStorageKey('klong-studio-agent-approval-v1')

const token = document.querySelector<HTMLMetaElement>('meta[name="klong-token"]')?.content || ''
const runtimeMode = ref<RuntimeMode>('local')
let studioRuntime: StudioRuntime | null = null
let runtimePromise: Promise<StudioRuntime> | null = null

const colorTheme = ref<ColorTheme>(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')
document.documentElement.dataset.theme = colorTheme.value

const activeView = ref<WorkspaceView>(account ? 'create' : 'agent')
const stageScrollEl = ref<HTMLElement | null>(null)
const agentScrollEl = ref<HTMLElement | null>(null)
const agentInputEl = ref<HTMLTextAreaElement | null>(null)
const agentFileInput = ref<HTMLInputElement | null>(null)
const imageFileInput = ref<HTMLInputElement | null>(null)
const maskFileInput = ref<HTMLInputElement | null>(null)
const videoFileInput = ref<HTMLInputElement | null>(null)
const videoLastFrameInput = ref<HTMLInputElement | null>(null)
const agentAssetPickerOpen = ref(false)
const agentDragOver = ref(false)
const uploadingAgentImage = ref(false)
const uploadedAgentAssets = reactive<Record<string, Record<string, any>>>({})
const videoAssetPickerOpen = ref(false)

const initialSidebarOpen = (() => {
  try {
    const saved = window.localStorage.getItem(sidebarStorageKey)
    if (saved === '0') return false
    if (saved === '1') return true
  } catch {}
  return typeof window !== 'undefined' ? window.innerWidth > 900 : true
})()
const agentSidebarOpen = ref<boolean>(initialSidebarOpen)
const initialApprovalMode = (() => {
  try {
    return window.localStorage.getItem(approvalStorageKey) === 'auto' ? 'auto' : 'manual'
  } catch {
    return 'manual'
  }
})()
const agentApprovalMode = ref<'manual' | 'auto'>(initialApprovalMode)
const approvingToolCall = ref<boolean>(false)
const agentInspectorOpen = ref<boolean>(false)
const agentInspectorIndex = ref<number>(0)
const rerunningInspectorJob = ref<boolean>(false)
const thinkExpandedMap = reactive<Record<string, boolean>>({})
const mobileStudioPane = ref<'controls' | 'stage'>('controls')

const headerNavOptions: TabOption<WorkspaceView>[] = [
  { value: 'agent', label: 'Agent', icon: 'lucide:sparkles' },
  { value: 'create', label: '图片', icon: 'lucide:image' },
  { value: 'video', label: '视频', icon: 'lucide:clapperboard' },
  { value: 'prompts', label: '提示词集', icon: 'lucide:book-open' },
  { value: 'gallery', label: '作品归档', icon: 'lucide:layers' },
]

const mobileNavItems: Array<{ value: WorkspaceView; shortLabel: string; icon: string }> = [
  { value: 'agent', shortLabel: 'Agent', icon: 'lucide:sparkles' },
  { value: 'create', shortLabel: '图片', icon: 'lucide:image' },
  { value: 'video', shortLabel: '视频', icon: 'lucide:clapperboard' },
  { value: 'prompts', shortLabel: '提示词', icon: 'lucide:book-open' },
  { value: 'gallery', shortLabel: '归档', icon: 'lucide:layers' },
]

const mobileHeaderTitle = computed(() => {
  if (activeView.value === 'agent') {
    return activeAgentSession.value?.title || '小恐龙 Agent'
  }
  if (activeView.value === 'create') return '图片创作'
  if (activeView.value === 'video') return '视频创作'
  if (activeView.value === 'prompts') return '提示词集'
  return '作品归档'
})

const imageMobilePaneOptions = computed<TabOption<'controls' | 'stage'>[]>(() => [
  { value: 'controls', label: '创作配置', icon: 'lucide:sliders-horizontal' },
  {
    value: 'stage',
    label: job.value
      ? `生成结果 (${job.value.result?.images?.length || job.value.count || 1})`
      : `画作舞台${boardImageAssets.value.length ? ` (${boardImageAssets.value.length})` : ''}`,
    icon: 'lucide:image',
    dot: submitting.value,
  },
])

const videoMobilePaneOptions = computed<TabOption<'controls' | 'stage'>[]>(() => [
  { value: 'controls', label: '运镜配置', icon: 'lucide:sliders-horizontal' },
  {
    value: 'stage',
    label: videoJob.value
      ? '当前成片'
      : `放映舞台${boardVideoAssets.value.length ? ` (${boardVideoAssets.value.length})` : ''}`,
    icon: 'lucide:clapperboard',
    dot: videoSubmitting.value,
  },
])

const officialImageRatios = IMAGE_RATIOS.slice(1) as Exclude<ImageRatio, 'auto'>[]
const imageResolutionTabOptions: TabOption<ImageResolution>[] = IMAGE_RESOLUTIONS.map((res) => ({
  value: res,
  label: res === 'auto' ? '自动' : res,
}))
const imageCountTabOptions: TabOption<number>[] = [1, 2, 4, 8].map((n) => ({
  value: n,
  label: `${n} 张`,
}))
const concurrencyModeOptions: TabOption<string>[] = [
  { value: 'auto', label: '自动并发' },
  { value: '1', label: '1 串行' },
  { value: '2', label: '2 并发' },
  { value: 'all', label: '全并发' },
]
const outputFormatOptions = computed<SelectOption[]>(() => {
  const base: SelectOption[] = [
    { value: 'auto', label: '自动格式' },
    { value: 'png', label: 'PNG 无损' },
    { value: 'jpeg', label: 'JPEG' },
    { value: 'webp', label: 'WebP' },
  ]
  if (isGptImage26Model(form.model)) {
    base.push({ value: 'gif', label: 'GIF 动图', badge: '2.6' })
    if (!inputImages.value.length) {
      base.push({ value: 'svg', label: 'SVG 矢量图', badge: '2.6' })
    }
  }
  return base
})
const geminiDeliveryOptions: TabOption<string>[] = [
  { value: 'auto', label: '自动' },
  { value: 'url', label: 'URL' },
  { value: 'b64', label: 'Base64' },
]
const gallerySortOptions: SelectOption[] = [
  { value: 'created_desc', label: '最新创建' },
  { value: 'created_asc', label: '最早创建' },
  { value: 'size_desc', label: '体积最大' },
  { value: 'name_asc', label: '名称排序' },
]

const updateStatus = reactive({ latestVersion: '', checkedAt: 0, checked: false, checking: false, error: '' })
const updateAvailable = computed(() => compareVersions(updateStatus.latestVersion, appVersion) > 0)
const updatingSystem = ref(false)

const sourceDisplay: Record<string, string> = {
  'banana-prompt-quicker': 'Banana',
  'awesome-gpt-image': 'GPT Image',
  'awesome-gpt4o-image-prompts': 'GPT-4o',
  'youmind-gpt-image-2': 'YouMind',
  'youmind-nano-banana-pro': 'Nano',
  'davidwu-gpt-image2-prompts': 'DavidWu',
  'freestylefly-gpt-image-2': 'Freestylefly',
}

const library = reactive<any>({ sources: [], syncing: true, prompt_count: 0, synced_at: '' })
const catalogModels = ref<CatalogModelEntry[]>([])
const boardAssets = ref<GalleryItem[]>([])

// Agent
type AgentEngineId = 'api' | 'codex' | 'claude' | 'agy'
type AgentSetupTabId = 'all' | 'agy' | 'codex' | 'claude'
type CliModelEntry = {
  id: string
  label: string
  description?: string
  default_effort?: string
  efforts?: string[]
}
type AgentRuntimeInfo = {
  id: AgentEngineId | string
  name: string
  badge?: string
  available: boolean
  binary?: string
  version?: string
  custom_path?: string
  install_cmd?: string
  can_auto_install?: boolean
  desktop_note?: string
  description?: string
  default_model?: string
  default_effort?: string
  models?: CliModelEntry[]
  ai_setup_prompt?: string
}

const agentEngineStorageKey = accountStorageKey('klong-studio-agent-engine-v1')
const cliModelsStorageKey = accountStorageKey('klong-studio-cli-models-v1')
const agentEffortStorageKey = accountStorageKey('klong-studio-agent-effort-v1')
const agentSessions = ref<Array<Record<string, any>>>([])
const activeAgentSession = ref<Record<string, any> | null>(null)
const agentRuntimes = ref<AgentRuntimeInfo[]>([
  { id: 'api', name: '小恐龙 Agent', badge: '内置联网', available: true, description: '内置多模态与联网检索助手' },
])
const agentEngine = ref<AgentEngineId>('api')
const cliAgentModel = ref('')
const agentReasoningEffort = ref('auto')
const cliModelByEngine = reactive<Record<string, string>>((() => {
  try { return JSON.parse(window.localStorage.getItem(cliModelsStorageKey) || '{}') || {} } catch { return {} }
})())
const effortByEngine = reactive<Record<string, string>>((() => {
  try { return JSON.parse(window.localStorage.getItem(agentEffortStorageKey) || '{}') || {} } catch { return {} }
})())
const agentSetupPrompts = reactive<Record<string, string>>({})
const agentSetupOpen = ref(false)
const agentSetupTab = ref<AgentSetupTabId>('all')
const copiedSetupPrompt = ref(false)
const cliCustomPathDraft = ref('')
const probingCliRuntimes = ref(false)
const installingCliRuntime = ref(false)
const agentModel = ref('')
const agentConnectionId = ref('')
const agentDraft = ref('')
const agentAttachedAssets = ref<Array<Record<string, any>>>([])
const sendingAgent = ref(false)
const agentJobsById = reactive<Record<string, Record<string, any>>>({})

// Image
const form = reactive<any>({
  prompt: '',
  connection_id: '',
  model: '',
  size: '1024x1024',
  aspect_ratio: '1:1',
  image_size: '1K',
  quality: 'auto',
  delivery: 'auto',
  output_format: 'auto',
  frame_count: '',
  frame_duration_ms: '',
  gif_only: true,
  filename: 'generated',
  count: 1,
  concurrency: 1,
})
const inputImages = ref<ReferenceImage[]>([])
const maskFile = ref<File | null>(null)
const maskPreviewUrl = ref('')
const submitting = ref(false)
const job = ref<Job | null>(null)
const startedAt = ref(0)
const elapsed = ref(0)

// Video
const videoForm = reactive({
  prompt: '',
  connection_id: '',
  model: '',
  aspect_ratio: '16:9',
  resolution: '720p',
  seconds: 5,
  task_mode: 'generate',
  style: 1,
  filename: 'video',
  reference_url: '',
})
const videoReferenceAsset = ref<Record<string, any> | null>(null)
const videoLocalFiles = ref<ReferenceImage[]>([])
const videoLastFrameFile = ref<File | null>(null)
const videoLastFramePreview = ref('')
const videoJob = ref<Job | null>(null)
const videoSubmitting = ref(false)
const videoStartedAt = ref(0)
const videoElapsed = ref(0)

// History & Library
const jobHistory = ref<JobSummary[]>([])
const prompts = ref<Prompt[]>([])
const promptTotal = ref(0)
const categories = ref<string[]>([])
const hasMore = ref(true)
const loadingPrompts = ref(false)
const loadSentinel = ref<HTMLElement | null>(null)
const filters = reactive({ keyword: '', source: 'all', category: 'all' })
const broken = reactive(new Set<string>())

const galleryMediaType = ref<'all' | 'image' | 'video'>('all')
const galleryItems = ref<GalleryItem[]>([])
const galleryKeyword = ref('')
const gallerySort = ref('created_desc')
const galleryPageSize = ref('24')
const galleryPage = ref(1)
const galleryPageCount = ref(1)
const loadingGallery = ref(false)
const gallerySelectedIds = reactive(new Set<string>())
const galleryMutationBusy = ref(false)
const galleryArchiveBusy = ref(false)

const selectedImage = ref<GalleryItem | null>(null)
const imageViewerSource = ref<'gallery' | 'prompt'>('gallery')

// Settings
const connectionOpen = ref(false)
const settingsSection = ref<SettingsTab>('connections')
const settingsStatus = reactive<any>({
  auto_route_groups: true,
  active_connection_id: '',
  active_connection: null,
  connections: [],
  keyring: { image_models: [], video_models: [], chat_models: [], model_owners: {} },
  base_url: 'https://api.klong.lat',
})
const editingConnectionId = ref('')
const connectionForm = reactive({
  name: '',
  base_url: 'https://api.klong.lat',
  api_key: '',
  default_model: 'gpt-image-2',
  m2a_protocol: false,
})
const testedModels = ref<string[]>([])
const testedVideoModels = ref<string[]>([])
const testedChatModels = ref<string[]>([])
const testedAllModels = ref<string[]>([])
const testedDetectedGroups = ref<string[]>([])
const testingConnection = ref(false)
const savingConnection = ref(false)

const storageStatus = reactive<any>({ output_dir: '', default_output_dir: '', locked: false, image_count: 0, total_bytes: 0 })
const storageDraftPath = ref('')
const storageBusy = ref(false)

const toasts = ref<ToastEntry[]>([])
const confirmation = ref<Required<ConfirmationOptions> | null>(null)

let observer: IntersectionObserver | null = null
let filterTimer: ReturnType<typeof setTimeout> | undefined
let galleryFilterTimer: ReturnType<typeof setTimeout> | undefined
let libraryTimer: ReturnType<typeof setTimeout> | undefined
let agentPollTimer: ReturnType<typeof setTimeout> | undefined
let requestVersion = 0
let galleryRequestVersion = 0
let toastSequence = 0
let inputImageSequence = 0
let confirmationResolver: ((confirmed: boolean) => void) | null = null
const pollingJobIds = new Set<string>()

// Computed
const connections = computed<ConnectionProfile[]>(() => settingsStatus.connections || [])
const readyGroupCount = computed(() => connections.value.filter((c) => c.key_configured).length)
const hasAnyReadyKey = computed(() => readyGroupCount.value > 0)
const activeConnection = computed<ConnectionProfile | null>(() => (
  connections.value.find((item) => item.id === settingsStatus.active_connection_id)
  || settingsStatus.active_connection
  || null
))
const activeConnectionLabel = computed(() => activeConnection.value?.name || '密钥已连接')
const editingConnection = computed<ConnectionProfile | null>(() => (
  connections.value.find((item) => item.id === editingConnectionId.value) || null
))
const syncedCounts = computed(() => ({
  image: testedModels.value.length || editingConnection.value?.models?.length || 0,
  video: testedVideoModels.value.length || editingConnection.value?.video_models?.length || 0,
  chat: testedChatModels.value.length || editingConnection.value?.chat_models?.length || 0,
}))

const imageHistoryItems = computed(() => jobHistory.value.filter((item) => item.media_type !== 'video'))
const videoHistoryItems = computed(() => jobHistory.value.filter((item) => item.media_type === 'video'))
const boardImageAssets = computed(() => boardAssets.value.filter((item) => item.media_type !== 'video'))
const boardVideoAssets = computed(() => boardAssets.value.filter((item) => item.media_type === 'video'))

const isAgentRunning = computed(() => (
  sendingAgent.value
  || activeAgentSession.value?.status === 'running'
  || activeAgentSession.value?.status === 'awaiting_approval'
))

const currentVideoSpec = computed(() => videoModelSpec(videoForm.model))
const availableVideoSeconds = computed(() => {
  const spec = currentVideoSpec.value
  const candidates = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30].filter((s) => s >= spec.min_seconds && s <= spec.max_seconds)
  const picked = candidates.length > 5
    ? [spec.min_seconds, spec.default_seconds, 5, 10, 15, spec.max_seconds]
        .filter((v, idx, arr) => v >= spec.min_seconds && v <= spec.max_seconds && arr.indexOf(v) === idx)
        .sort((a, b) => a - b)
        .slice(0, 5)
    : candidates
  return picked.length ? picked : [spec.default_seconds]
})

const minimaxStyleOptions: TabOption<number>[] = [
  { value: 1, label: '文戏 1' },
  { value: 2, label: '文戏 2' },
  { value: 3, label: '武戏 1' },
  { value: 4, label: '武戏 2' },
]

const videoTaskModeOptions = computed<TabOption<string>[]>(() => {
  const labelMap: Record<string, string> = { generate: '常规生成', edit: '视频编辑', extend: '续拍延长' }
  return currentVideoSpec.value.modes.map((m) => ({ value: m, label: labelMap[m] || m }))
})

const maxVideoRefImages = computed(() => {
  const low = String(videoForm.model || '').toLowerCase()
  if (low === 'grok-imagine-video-1.5') return 14
  if (low === 'seedance2.5' || low === 'seedance2.5-flash') return 16
  if (low.startsWith('seedance2.0') || low === 'minimax-h3') return 9
  return 10
})

const isGrokSingleFirstFrame = computed(() => {
  const totalRefs = videoLocalFiles.value.length + (videoReferenceAsset.value ? 1 : 0)
  return String(videoForm.model || '').toLowerCase() === 'grok-imagine-video-1.5' && totalRefs === 1 && !videoLastFrameFile.value
})

const canSubmitVideo = computed(() => (
  Boolean(videoForm.prompt.trim()) || isGrokSingleFirstFrame.value
))

const videoResolutionTabOptions = computed<TabOption<string>[]>(() => {
  const low = String(videoForm.model || '').toLowerCase()
  const totalRefs = videoLocalFiles.value.length + (videoReferenceAsset.value ? 1 : 0)
  const grokNeeds720Max = low === 'grok-imagine-video-1.5' && (Boolean(videoLastFrameFile.value) || totalRefs > 1)
  return currentVideoSpec.value.resolutions
    .filter((res) => !(grokNeeds720Max && res === '1080p'))
    .map((res) => ({ value: res, label: res }))
})

const videoSecondsTabOptions = computed<TabOption<number>[]>(() => (
  availableVideoSeconds.value.map((sec) => ({ value: sec, label: `${sec}s` }))
))

const supportedQualities = computed(() => modelQualityOptions(form.model))
const qualitySelectOptions = computed<SelectOption[]>(() => (
  supportedQualities.value.map((q) => ({ value: q, label: q === 'auto' ? '自动质量' : q.toUpperCase() }))
))

const promptCategoryOptions = computed<SelectOption[]>(() => [
  { value: 'all', label: '全部分类' },
  ...categories.value.map((c) => ({ value: c, label: c })),
])

// Progressive Image Loading & Balanced Horizontal Masonry + Batch Slot Engine
const windowWidth = ref<number>(typeof window !== 'undefined' ? window.innerWidth : 1440)
function onWindowResize() {
  windowWidth.value = window.innerWidth
}
const loadedImgUrls = reactive(new Set<string>())
function isImgLoaded(url?: string): boolean {
  return !url || loadedImgUrls.has(url)
}
function markImgLoaded(url?: string) {
  if (url) loadedImgUrls.add(url)
}

const dismissedFailureStorageKey = accountStorageKey('klong-studio-dismissed-failures-v1')
const dismissedFailureKeys = reactive(new Set<string>((() => {
  try {
    const arr = JSON.parse(window.sessionStorage.getItem(dismissedFailureStorageKey) || '[]')
    return Array.isArray(arr) ? arr.map(String) : []
  } catch {
    return []
  }
})()))
function persistDismissedFailures() {
  try {
    window.sessionStorage.setItem(dismissedFailureStorageKey, JSON.stringify([...dismissedFailureKeys].slice(-200)))
  } catch {}
}

type ParsedFriendlyError = {
  title: string
  summary: string
  hasExtraRaw: boolean
}

function parseFriendlyJobError(rawInput: unknown): ParsedFriendlyError {
  const raw = String(rawInput || '').trim()
  if (!raw) {
    return { title: '生成未完成', summary: '上游未返回有效结果，可点击重试或移除此卡片。', hasExtraRaw: false }
  }
  const stripped = raw
    .replace(/^Image\s+\d+\s+failed(?:\s+after\s+\d+\s+attempts)?:\s*/i, '')
    .trim()

  const assistantIdx = stripped.toLowerCase().indexOf('assistant text:')
  if (assistantIdx >= 0 || stripped.toLowerCase().includes('did not return a final image')) {
    const noteRaw = assistantIdx >= 0 ? stripped.slice(assistantIdx + 'assistant text:'.length) : stripped
    const cleanNote = noteRaw
      .replace(/upstream did not return a final image;?/gi, '')
      .replace(/\*\*/g, '')
      .replace(/`/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    return {
      title: '模型仅返回了文本说明，未输出图像',
      summary: cleanNote
        ? (cleanNote.length > 110 ? `${cleanNote.slice(0, 108)}…` : cleanNote)
        : '该模型当前将请求按文本对话回复，建议调整提示词为直接画面描述或重试一张。',
      hasExtraRaw: raw.length > 130,
    }
  }
  const low = stripped.toLowerCase()
  if (low.includes('remote end closed') || low.includes('connection') || low.includes('timed out') || low.includes('timeout') || low.includes('aborted')) {
    return {
      title: '网络连接中断或生成超时',
      summary: '长耗时渲染途中代理或上游连接断开，点击「补画此张」即可单独重跑。',
      hasExtraRaw: true,
    }
  }
  if (low.includes('429') || low.includes('rate limit') || low.includes('too many requests')) {
    return {
      title: '当前通道并发繁忙 (429)',
      summary: '上游节点瞬时请求较多，稍候片刻点击重试即可恢复。',
      hasExtraRaw: raw.length > 80,
    }
  }
  if (low.includes('401') || low.includes('403') || low.includes('quota') || low.includes('余额') || low.includes('令牌')) {
    return {
      title: '密钥权限受限或额度不足',
      summary: stripped.slice(0, 110),
      hasExtraRaw: stripped.length > 110,
    }
  }
  if (low.includes('safety') || low.includes('moderation') || low.includes('policy') || low.includes('content_filter') || stripped.includes('敏感') || stripped.includes('拦截')) {
    return {
      title: '触发内容安全策略拦截',
      summary: '提示词或参考图触发了上游安全审核，建议微调描述措辞后重试。',
      hasExtraRaw: true,
    }
  }
  const cleanMsg = stripped.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()
  return {
    title: '生成未完成',
    summary: cleanMsg.length > 115 ? `${cleanMsg.slice(0, 112)}…` : cleanMsg,
    hasExtraRaw: raw.length > 120,
  }
}

const batchCardAspectCss = computed<string>(() => {
  const j = job.value
  const rawRatio = String(j?.aspect_ratio || form.aspect_ratio || '').trim()
  if (/^\d+\s*:\s*\d+$/.test(rawRatio)) {
    const [w, h] = rawRatio.split(':').map((n) => Number(n.trim()))
    if (w > 0 && h > 0) return `${w} / ${h}`
  }
  const rawSize = String(j?.size || form.size || '').trim()
  const m = rawSize.match(/^(\d+)\s*[xX×]\s*(\d+)$/)
  if (m) {
    const w = Number(m[1])
    const h = Number(m[2])
    if (w > 0 && h > 0) return `${w} / ${h}`
  }
  const firstImg = j?.result?.images?.[0]
  if (firstImg?.width && firstImg?.height) return `${firstImg.width} / ${firstImg.height}`
  return '1 / 1'
})

const stageBatchImageCount = computed<number>(() => (
  Array.isArray(job.value?.result?.images) ? job.value.result.images.length : 0
))

const visibleBatchFailures = computed<Array<{ key: string; index: number; error: string }>>(() => {
  const j = job.value
  if (!j) return []
  const rawFailures = Array.isArray(j.result?.failures) ? j.result.failures : []
  const out: Array<{ key: string; index: number; error: string }> = []
  if (rawFailures.length) {
    rawFailures.forEach((f: any, idx: number) => {
      const slotIdx = Number(f?.index) || (stageBatchImageCount.value + idx + 1)
      const key = `${j.id}:${f?.batch_id || 'init'}:${slotIdx}:${idx}`
      if (!dismissedFailureKeys.has(key)) {
        out.push({ key, index: slotIdx, error: String(f?.error || j.error || '生成失败') })
      }
    })
  } else if (j.error && !['queued', 'running'].includes(j.status) && stageBatchImageCount.value === 0) {
    const key = `${j.id}:root:1:0`
    if (!dismissedFailureKeys.has(key)) {
      out.push({ key, index: 1, error: String(j.error) })
    }
  }
  return out
})

type StageBatchSlot = {
  key: string
  kind: 'image' | 'loading' | 'error'
  displayIndex: number
  image?: Record<string, any>
  failureKey?: string
  parsedError?: ParsedFriendlyError
}

const stageBatchSlots = computed<StageBatchSlot[]>(() => {
  const j = job.value
  if (!j) return []
  const imgs: Array<Record<string, any>> = Array.isArray(j.result?.images) ? j.result.images : []
  const isRunning = ['queued', 'running'].includes(String(j.status))
  const currentBatch = j.result?.current_batch
  const pendingCount = isRunning
    ? (currentBatch
        ? Math.max(0, (Number(currentBatch.count) || 1) - (Number(currentBatch.succeeded) || 0) - (Number(currentBatch.failed) || 0))
        : Math.max(0, (Number(j.count) || 1) - imgs.length - (Array.isArray(j.result?.failures) ? j.result.failures.length : 0)))
    : 0

  const slots: StageBatchSlot[] = []
  imgs.forEach((img, idx) => {
    slots.push({
      key: `img-${img.id || img.index || idx}`,
      kind: 'image',
      displayIndex: slots.length + 1,
      image: img,
    })
  })
  visibleBatchFailures.value.forEach((fail) => {
    slots.push({
      key: `err-${fail.key}`,
      kind: 'error',
      displayIndex: slots.length + 1,
      failureKey: fail.key,
      parsedError: parseFriendlyJobError(fail.error),
    })
  })
  for (let i = 0; i < pendingCount; i += 1) {
    slots.push({
      key: `load-${i}`,
      kind: 'loading',
      displayIndex: slots.length + 1,
    })
  }
  return slots
})

const batchGridClass = computed(() => {
  const n = stageBatchSlots.value.length
  if (n <= 1) return 'cols-1'
  if (n === 2) return 'cols-2'
  if (n === 3) return 'cols-3'
  if (n === 4) return 'cols-4'
  return 'cols-multi'
})

function distributeBalancedColumns<T>(items: T[], colCount: number, estimateRatio: (item: T) => number): T[][] {
  const safeCols = Math.max(1, colCount)
  if (safeCols === 1) return [items]
  const cols: T[][] = Array.from({ length: safeCols }, () => [])
  const heights = new Array<number>(safeCols).fill(0)
  for (const item of items) {
    let minIdx = 0
    for (let i = 1; i < safeCols; i += 1) {
      if (heights[i] < heights[minIdx] - 0.02) minIdx = i
    }
    cols[minIdx].push(item)
    heights[minIdx] += Math.max(0.45, Math.min(2.2, estimateRatio(item))) + 0.08
  }
  return cols
}

const boardColCount = computed(() => {
  const w = windowWidth.value
  if (w >= 1720) return 4
  if (w >= 1120) return 3
  if (w >= 640) return 2
  return 1
})

const promptColCount = computed(() => {
  const w = windowWidth.value
  if (w >= 1840) return 5
  if (w >= 1260) return 4
  if (w >= 860) return 3
  if (w >= 560) return 2
  return 1
})

const balancedBoardColumns = computed(() => (
  distributeBalancedColumns(boardImageAssets.value, boardColCount.value, (img) => (
    (img.width && img.height && img.width > 0) ? (img.height / img.width) : 1
  ))
))

const balancedPromptColumns = computed(() => (
  distributeBalancedColumns(prompts.value, promptColCount.value, (it) => (
    it.preview ? 1.15 : 0.65
  ))
))

const galleryMediaTabOptions = computed<TabOption<'all' | 'image' | 'video'>[]>(() => [
  { value: 'all', label: `全部 (${storageStatus.image_count || 0})` },
  { value: 'image', label: `图像 (${storageStatus.photo_count ?? storageStatus.image_count ?? 0})` },
  { value: 'video', label: `视频 (${storageStatus.video_count ?? 0})` },
])

function downloadHref(url: string) {
  return url ? (studioRuntime?.downloadUrl(url) || url) : ''
}

const videoDownloadUrl = computed(() => {
  const url = videoJob.value?.result?.videos?.[0]?.url || videoJob.value?.video_url || ''
  return downloadHref(url)
})
const viewerDownloadUrl = computed(() => downloadHref(selectedImage.value?.url || ''))

function ratioShapeStyle(ratio: string) {
  const [wRaw, hRaw] = ratio.split(':').map(Number)
  const w = wRaw || 1
  const h = hRaw || 1
  const maxSide = 15
  if (w >= h) {
    return { width: `${maxSide}px`, height: `${Math.max(5, Math.round((maxSide * h) / w))}px` }
  }
  return { width: `${Math.max(5, Math.round((maxSide * w) / h))}px`, height: `${maxSide}px` }
}

const isGeminiModel = computed(() => imageModelProtocol(form.model) === 'gemini')
const activeImageRatio = computed(() => {
  if (form.aspect_ratio && IMAGE_RATIOS.includes(form.aspect_ratio)) return form.aspect_ratio
  return imageSizePreset(form.size || 'auto').ratio
})
const activeImageResolution = computed(() => {
  if (form.image_size && IMAGE_RESOLUTIONS.includes(form.image_size)) return form.image_size
  return imageSizePreset(form.size || 'auto').resolution
})

function applyQuickRatio(ratio: ImageRatio) {
  if (ratio === 'auto') {
    form.size = ''
    form.aspect_ratio = ''
    form.image_size = ''
    return
  }
  const res: ImageResolution = activeImageResolution.value === 'auto' ? '1K' : activeImageResolution.value as ImageResolution
  const preset = IMAGE_SIZE_PRESETS.find((p) => p.ratio === ratio && p.resolution === res)
  form.aspect_ratio = ratio
  form.image_size = res
  form.size = preset && preset.value !== 'auto' ? preset.value : ''
}

function applyQuickResolution(resolution: ImageResolution) {
  if (resolution === 'auto') {
    form.size = ''
    form.aspect_ratio = ''
    form.image_size = ''
    return
  }
  const ratio: ImageRatio = activeImageRatio.value === 'auto' ? '1:1' : activeImageRatio.value as ImageRatio
  const preset = IMAGE_SIZE_PRESETS.find((p) => p.ratio === ratio && p.resolution === resolution)
  form.aspect_ratio = ratio
  form.image_size = resolution
  form.size = preset && preset.value !== 'auto' ? preset.value : ''
}

const selectedSizeLabel = computed(() => {
  const ratio = activeImageRatio.value
  const res = activeImageResolution.value
  if (ratio === 'auto' || res === 'auto') return imageSizeLabel(form.size || 'auto')
  if (isGeminiModel.value) {
    const px = geminiImageSizePixels(ratio as ImageRatio, res as ImageResolution)
    return px || `${ratio} / ${res}`
  }
  return form.size || `${ratio} / ${res}`
})

const readyConnections = computed(() => connections.value.filter((c) => c.key_configured))

const allModels = computed(() => Array.from(new Set([
  ...(settingsStatus.keyring?.image_models || []),
  ...readyConnections.value.flatMap((c) => c.models || []),
  ...(hasAnyReadyKey.value && form.model ? [form.model] : []),
].filter((m) => Boolean(m) && !(String(m).toLowerCase().startsWith('gpt-') && !String(m).toLowerCase().startsWith('gpt-image-'))))))

const allVideoModels = computed(() => Array.from(new Set([
  ...(settingsStatus.keyring?.video_models || []),
  ...readyConnections.value.flatMap((c) => c.video_models || []),
  ...(hasAnyReadyKey.value && videoForm.model ? [videoForm.model] : []),
].filter(Boolean))))

const allAgentModels = computed(() => {
  const list = Array.from(new Set([
    ...(settingsStatus.keyring?.chat_models || []),
    ...readyConnections.value.flatMap((c) => c.chat_models || []),
    ...(hasAnyReadyKey.value && agentModel.value ? [agentModel.value] : []),
  ].filter(Boolean)))
  return list.sort((a, b) => {
    const aNoTool = a.toLowerCase() === 'gpt-6' || String(getCatalogModel(a)?.description || '').includes('不支持工具')
    const bNoTool = b.toLowerCase() === 'gpt-6' || String(getCatalogModel(b)?.description || '').includes('不支持工具')
    return Number(aNoTool) - Number(bNoTool)
  })
})

const SCOPED_MODEL_SEP = '::'

function encodeScopedModel(connectionId: string, model: string): string {
  return connectionId && model ? `${connectionId}${SCOPED_MODEL_SEP}${model}` : model
}

function decodeScopedModel(raw: string | number): { connectionId: string; model: string } {
  const str = String(raw || '').trim()
  const idx = str.indexOf(SCOPED_MODEL_SEP)
  if (idx > 0) {
    return {
      connectionId: str.slice(0, idx),
      model: str.slice(idx + SCOPED_MODEL_SEP.length),
    }
  }
  return { connectionId: '', model: str }
}

function connectionGroupLabel(conn: ConnectionProfile): string {
  const rawName = String(conn.name || '').trim()
  if (rawName && !['默认连接', '默认密钥', '新连接', '未命名连接'].includes(rawName)) {
    return rawName
  }
  return conn.detected_groups?.[0] || rawName || '默认分组'
}

function resolveScopedModelValue(connectionId: string, model: string, options: SelectOption[]): string {
  if (!model) return ''
  if (connectionId) {
    const exact = encodeScopedModel(connectionId, model)
    if (options.some((o) => String(o.value) === exact)) return exact
  }
  const activeId = settingsStatus.active_connection_id || ''
  if (activeId) {
    const activeExact = encodeScopedModel(activeId, model)
    if (options.some((o) => String(o.value) === activeExact)) return activeExact
  }
  const firstMatch = options.find((o) => o.label === model || String(o.value) === model)
  if (firstMatch) return String(firstMatch.value)
  return encodeScopedModel(connectionId, model)
}

function buildGroupedModelOptions(kind: 'image' | 'video' | 'chat'): SelectOption[] {
  const items: SelectOption[] = []
  for (const conn of readyConnections.value) {
    const groupLabel = connectionGroupLabel(conn)
    let models: string[] = []
    if (kind === 'image') {
      models = (conn.models || []).filter((m) => (
        Boolean(m) && (isPlatformId(conn.id) || !(String(m).toLowerCase().startsWith('gpt-') && !String(m).toLowerCase().startsWith('gpt-image-')))
      ))
    } else if (kind === 'video') {
      models = (conn.video_models || []).filter(Boolean)
    } else {
      models = [...(conn.chat_models || []).filter(Boolean)].sort((a, b) => {
        const aNoTool = a.toLowerCase() === 'gpt-6' || String(getCatalogModel(a)?.description || '').includes('不支持工具')
        const bNoTool = b.toLowerCase() === 'gpt-6' || String(getCatalogModel(b)?.description || '').includes('不支持工具')
        return Number(aNoTool) - Number(bNoTool)
      })
    }
    const seenInConn = new Set<string>()
    for (const m of models) {
      if (seenInConn.has(m)) continue
      seenInConn.add(m)
      items.push({
        value: encodeScopedModel(conn.id, m),
        label: m,
        group: groupLabel,
        groupId: conn.id,
      })
    }
  }
  return items
}

const imageModelSelectOptions = computed(() => buildGroupedModelOptions('image'))
const videoModelSelectOptions = computed(() => buildGroupedModelOptions('video'))
const agentModelSelectOptions = computed(() => buildGroupedModelOptions('chat'))

const agentEngineSelectOptions = computed<SelectOption[]>(() => (
  agentRuntimes.value.map((rt) => ({
    value: rt.id,
    label: rt.id === 'agy' ? 'Antigravity' : rt.name,
    badge: rt.badge || (rt.id === 'api' ? '内置联网' : (rt.available ? '已就绪' : '待连接')),
    sublabel: rt.id === 'api'
      ? '联网搜索 / 读网页 / 词库 / 生图视频'
      : (rt.available
        ? '本机已就绪 / 支持切换模型与思考档位'
        : '点击复制 AI 自动配置文案或一键安装'),
  }))
))

const localCliRuntimes = computed<AgentRuntimeInfo[]>(() => (
  agentRuntimes.value.filter((r) => r.id !== 'api')
))

const activeCliRuntime = computed<AgentRuntimeInfo | null>(() => (
  agentRuntimes.value.find((r) => r.id === agentEngine.value) || null
))

const cliModelSelectOptions = computed<SelectOption[]>(() => {
  const rt = activeCliRuntime.value
  const models = rt?.models || []
  const opts: SelectOption[] = models.map((m) => ({
    value: m.id,
    label: m.label || m.id,
    badge: m.id === rt?.default_model ? '默认' : undefined,
  }))
  if (cliAgentModel.value && !opts.some((o) => String(o.value) === cliAgentModel.value)) {
    opts.unshift({
      value: cliAgentModel.value,
      label: cliAgentModel.value,
      badge: '自定义',
    })
  }
  return opts
})

const EFFORT_META: Record<string, { label: string; short: string; sublabel: string }> = {
  auto: { label: '思考: 自动', short: '', sublabel: '跟随模型默认推理策略' },
  low: { label: '思考: 低', short: '思考: 低', sublabel: '轻量快速推理' },
  medium: { label: '思考: 中', short: '思考: 中', sublabel: '均衡思考深度' },
  high: { label: '思考: 高', short: '思考: 高', sublabel: '深度逻辑推理' },
  xhigh: { label: '思考: 超高', short: '思考: 超高', sublabel: '高强度复杂推理' },
  max: { label: '思考: 极致', short: '思考: 极致', sublabel: '最大推理预算' },
  ultra: { label: '思考: Ultra', short: '思考: Ultra', sublabel: '旗舰满血深度思考' },
}

const reasoningEffortSelectOptions = computed<SelectOption[]>(() => {
  let keys: string[] = ['auto', 'low', 'medium', 'high', 'xhigh']
  if (agentEngine.value !== 'api') {
    const rt = activeCliRuntime.value
    const curModelObj = (rt?.models || []).find((m) => m.id === cliAgentModel.value)
    const modelEfforts = curModelObj?.efforts?.length
      ? curModelObj.efforts
      : (agentEngine.value === 'codex' ? ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'] : ['low', 'medium', 'high', 'max'])
    keys = ['auto', ...modelEfforts.filter((k) => k !== 'auto')]
  }
  return keys.map((k) => {
    const meta = EFFORT_META[k] || { label: `思考: ${k}`, short: `思考: ${k}`, sublabel: '' }
    return {
      value: k,
      label: meta.label,
      badge: k === 'auto' ? undefined : k,
    }
  })
})

const agentSetupTabOptions = computed<TabOption<AgentSetupTabId>[]>(() => [
  { value: 'all', label: '全部一键配齐', icon: 'lucide:layers' },
  { value: 'agy', label: 'Antigravity', dot: Boolean(agentRuntimes.value.find((r) => r.id === 'agy')?.available) },
  { value: 'codex', label: 'Codex', dot: Boolean(agentRuntimes.value.find((r) => r.id === 'codex')?.available) },
  { value: 'claude', label: 'Claude Code', dot: Boolean(agentRuntimes.value.find((r) => r.id === 'claude')?.available) },
])

const selectedSetupRuntime = computed<AgentRuntimeInfo | null>(() => {
  if (agentSetupTab.value === 'all') return null
  return agentRuntimes.value.find((r) => r.id === agentSetupTab.value) || null
})

const currentSetupPromptText = computed(() => {
  const tab = agentSetupTab.value
  if (agentSetupPrompts[tab]) return agentSetupPrompts[tab]
  if (tab !== 'all') {
    const rt = agentRuntimes.value.find((r) => r.id === tab)
    if (rt?.ai_setup_prompt) return rt.ai_setup_prompt
  }
  const apiRt = agentRuntimes.value.find((r) => r.id === 'api')
  return apiRt?.ai_setup_prompt || '请帮我在本机配置 Antigravity / Codex / Claude Code 命令行桥接器，并将小恐龙工作台 klong-image Skill 挂载到全局技能目录。'
})

function agentDisplayName(engineRaw?: string): string {
  const id = String(engineRaw || 'api').toLowerCase()
  if (id === 'codex') return 'Codex'
  if (id === 'claude') return 'Claude Code'
  if (id === 'agy') return 'Antigravity'
  return '小恐龙 Agent'
}

function cleanMsgModelLabel(rawModel?: string): string {
  const m = String(rawModel || '').trim()
  if (!m || m === 'native' || m === 'default') return ''
  const low = m.toLowerCase()
  if (low.includes('codex-cli') || low.includes('claude-code') || m.includes('内置')) return ''
  return m
}

function formatEffortShort(effortRaw?: string): string {
  const k = String(effortRaw || '').trim().toLowerCase()
  if (!k || k === 'auto' || k === 'default') return ''
  return EFFORT_META[k]?.short || `思考: ${k}`
}

function syncCliModelAndEffort(engineId: AgentEngineId) {
  if (engineId === 'api') {
    agentReasoningEffort.value = effortByEngine.api || 'auto'
    return
  }
  const rt = agentRuntimes.value.find((r) => r.id === engineId)
  const models = rt?.models || []
  const savedModel = cliModelByEngine[engineId] || ''
  const validSaved = savedModel && (!models.length || models.some((m) => m.id === savedModel)) ? savedModel : ''
  if (savedModel && !validSaved) {
    delete cliModelByEngine[engineId]
    try { window.localStorage.setItem(cliModelsStorageKey, JSON.stringify(cliModelByEngine)) } catch {}
  }
  const nextModel = validSaved || rt?.default_model || models[0]?.id || ''
  cliAgentModel.value = nextModel

  const matchedModel = models.find((m) => m.id === nextModel)
  const allowedEfforts = matchedModel?.efforts?.length
    ? matchedModel.efforts
    : (engineId === 'codex' ? ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'] : ['low', 'medium', 'high', 'xhigh', 'max'])
  const savedEffort = effortByEngine[engineId] || ''
  if (savedEffort && (savedEffort === 'auto' || allowedEfforts.includes(savedEffort))) {
    agentReasoningEffort.value = savedEffort
  } else {
    const defEf = String(rt?.default_effort || matchedModel?.default_effort || 'auto').toLowerCase()
    agentReasoningEffort.value = (defEf === 'auto' || allowedEfforts.includes(defEf)) ? defEf : 'auto'
  }
}

function onPickCliAgentModel(nextModelRaw: string) {
  const m = String(nextModelRaw || '').trim()
  if (!m) return
  cliAgentModel.value = m
  if (agentEngine.value !== 'api') {
    cliModelByEngine[agentEngine.value] = m
    try { window.localStorage.setItem(cliModelsStorageKey, JSON.stringify(cliModelByEngine)) } catch {}
    const rt = activeCliRuntime.value
    const matched = (rt?.models || []).find((item) => item.id === m)
    if (matched?.efforts?.length && agentReasoningEffort.value !== 'auto' && !matched.efforts.includes(agentReasoningEffort.value)) {
      const fallbackEf = matched.default_effort && matched.efforts.includes(matched.default_effort)
        ? matched.default_effort
        : matched.efforts[matched.efforts.length - 1]
      agentReasoningEffort.value = fallbackEf || 'auto'
    }
  }
}

function onPickReasoningEffort(nextEffortRaw: string) {
  const ef = String(nextEffortRaw || 'auto').trim().toLowerCase() || 'auto'
  agentReasoningEffort.value = ef
  effortByEngine[agentEngine.value] = ef
  try { window.localStorage.setItem(agentEffortStorageKey, JSON.stringify(effortByEngine)) } catch {}
}

function openAgentSetupModal(tab: AgentSetupTabId | string = 'all') {
  const normTab: AgentSetupTabId = (['all', 'agy', 'codex', 'claude'].includes(tab) ? tab : 'all') as AgentSetupTabId
  agentSetupTab.value = normTab
  copiedSetupPrompt.value = false
  if (normTab !== 'all') {
    const rt = agentRuntimes.value.find((r) => r.id === normTab)
    cliCustomPathDraft.value = String(rt?.custom_path || '')
  } else {
    cliCustomPathDraft.value = ''
  }
  agentSetupOpen.value = true
}

function onSwitchAgentSetupTab(nextTab: AgentSetupTabId) {
  agentSetupTab.value = nextTab
  copiedSetupPrompt.value = false
  if (nextTab !== 'all') {
    const rt = agentRuntimes.value.find((r) => r.id === nextTab)
    cliCustomPathDraft.value = String(rt?.custom_path || '')
  }
}

async function copyAiSetupPrompt() {
  const text = currentSetupPromptText.value
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    copiedSetupPrompt.value = true
    showToast('success', '已复制配置指令！直接粘贴发给 AI 对话框即可自动配好')
    setTimeout(() => {
      copiedSetupPrompt.value = false
    }, 2400)
  } catch {
    showToast('error', '复制失败，请手动选中文本复制')
  }
}

function openCliEngineSetup(engineId: string) {
  openAgentSetupModal(engineId)
}

function onPickAgentEngine(nextId: string) {
  const normalized = (['api', 'codex', 'claude', 'agy'].includes(nextId) ? nextId : 'api') as AgentEngineId
  if (normalized === 'api') {
    agentEngine.value = 'api'
    syncCliModelAndEffort('api')
    try { window.localStorage.setItem(agentEngineStorageKey, 'api') } catch {}
    return
  }
  const rt = agentRuntimes.value.find((r) => r.id === normalized)
  if (!rt || !rt.available) {
    openAgentSetupModal(normalized)
    return
  }
  agentEngine.value = normalized
  syncCliModelAndEffort(normalized)
  try { window.localStorage.setItem(agentEngineStorageKey, normalized) } catch {}
  showToast('info', `已切换至 ${agentDisplayName(normalized)}${cliAgentModel.value ? ` (${cliAgentModel.value})` : ''}`)
}

async function refreshAllCliRuntimes() {
  if (probingCliRuntimes.value) return
  try {
    probingCliRuntimes.value = true
    const data = await api('/api/agent/runtimes?refresh=1')
    if (Array.isArray(data?.runtimes)) {
      agentRuntimes.value = data.runtimes
      if (data.setup_prompts && typeof data.setup_prompts === 'object') {
        Object.assign(agentSetupPrompts, data.setup_prompts)
      }
      syncCliModelAndEffort(agentEngine.value)
      const readyNames = agentRuntimes.value.filter((r) => r.id !== 'api' && r.available).map((r) => agentDisplayName(String(r.id)))
      showToast('success', readyNames.length ? `检测完成，已就绪：${readyNames.join(' / ')}` : '检测完成，暂未发现新增 CLI')
    }
  } catch (error: any) {
    showToast('error', error.message)
  } finally {
    probingCliRuntimes.value = false
  }
}

async function saveAndDetectCliEngine() {
  const target = selectedSetupRuntime.value
  if (!target || probingCliRuntimes.value) return
  try {
    probingCliRuntimes.value = true
    const data = await api('/api/agent/runtimes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [target.id]: cliCustomPathDraft.value.trim() }),
    })
    if (Array.isArray(data?.runtimes)) {
      agentRuntimes.value = data.runtimes
      if (data.setup_prompts && typeof data.setup_prompts === 'object') {
        Object.assign(agentSetupPrompts, data.setup_prompts)
      }
      const refreshed = agentRuntimes.value.find((r) => r.id === target.id) || null
      if (refreshed?.available) {
        agentEngine.value = refreshed.id as AgentEngineId
        syncCliModelAndEffort(agentEngine.value)
        try { window.localStorage.setItem(agentEngineStorageKey, refreshed.id) } catch {}
        agentSetupOpen.value = false
        showToast('success', `已连接 ${agentDisplayName(String(refreshed.id))}`)
      } else {
        showToast('warning', `暂未检测到可用的 ${agentDisplayName(String(target.id))} 命令行桥接器`)
      }
    }
  } catch (error: any) {
    showToast('error', error.message)
  } finally {
    probingCliRuntimes.value = false
  }
}

async function installAndConnectCliEngine() {
  const target = selectedSetupRuntime.value
  if (!target || installingCliRuntime.value) return
  try {
    installingCliRuntime.value = true
    const data = await api('/api/agent/runtimes/install', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ engine: target.id }),
    })
    if (Array.isArray(data?.runtimes)) {
      agentRuntimes.value = data.runtimes
      if (data.setup_prompts && typeof data.setup_prompts === 'object') {
        Object.assign(agentSetupPrompts, data.setup_prompts)
      }
      const refreshed = agentRuntimes.value.find((r) => r.id === target.id) || null
      if (refreshed?.available) {
        agentEngine.value = refreshed.id as AgentEngineId
        syncCliModelAndEffort(agentEngine.value)
        try { window.localStorage.setItem(agentEngineStorageKey, refreshed.id) } catch {}
        agentSetupOpen.value = false
        showToast('success', `已自动安装并连接 ${agentDisplayName(String(refreshed.id))}`)
      } else {
        showToast('warning', `${agentDisplayName(String(target.id))} 安装完成但尚未在 PATH 中就绪，请点击重新检测`)
      }
    }
  } catch (error: any) {
    showToast('error', error.message)
  } finally {
    installingCliRuntime.value = false
  }
}

function onPickScopedImageModel(raw: string | number) {
  const { connectionId, model } = decodeScopedModel(raw)
  if (connectionId) form.connection_id = connectionId
  form.model = model
  normalizeModel()
}

function onPickScopedVideoModel(raw: string | number) {
  const { connectionId, model } = decodeScopedModel(raw)
  if (connectionId) videoForm.connection_id = connectionId
  videoForm.model = model
  normalizeVideoModel()
}

function onPickScopedAgentModel(raw: string | number) {
  const { connectionId, model } = decodeScopedModel(raw)
  if (connectionId) agentConnectionId.value = connectionId
  agentModel.value = model
}

const hasFilters = computed(() => Boolean(filters.keyword.trim() || filters.source !== 'all' || filters.category !== 'all'))
const galleryActionBusy = computed(() => galleryMutationBusy.value || galleryArchiveBusy.value)
const gallerySelectionCount = computed(() => gallerySelectedIds.size)
const galleryPageSelected = computed(() => galleryItems.value.length > 0 && galleryItems.value.every((i) => gallerySelectedIds.has(i.id)))

const inspectorEntries = computed<InspectorEntry[]>(() => {
  const msgs = activeAgentSession.value?.messages
  if (!Array.isArray(msgs) || !msgs.length) return []
  const list: InspectorEntry[] = []
  let latestUserPrompt = ''
  for (const m of msgs) {
    if (m.role === 'user') {
      latestUserPrompt = String(m.content || '').trim()
      continue
    }
    const calls = Array.isArray(m.tool_calls) ? m.tool_calls : []
    const jobs = Array.isArray(m.jobs) ? m.jobs : []
    if (calls.length) {
      let jobCursor = 0
      calls.forEach((tc: Record<string, any>, idx: number) => {
        const outJobId = tc?.output?.job_id || ''
        let matchedJob = outJobId ? jobs.find((j: any) => j.id === outJobId) : null
        if (!matchedJob && (tc?.name === 'generate_image' || tc?.name === 'generate_video') && jobs[jobCursor]) {
          matchedJob = jobs[jobCursor]
          jobCursor += 1
        }
        list.push({
          key: `${m.id}-tc-${idx}`,
          callId: String(tc?.id || ''),
          msgId: String(m.id || ''),
          userPrompt: latestUserPrompt,
          agentModel: String(m.model || activeAgentSession.value?.model || ''),
          thinkingSeconds: Number(m.thinking_seconds || 0),
          toolName: String(tc?.name || 'tool'),
          toolStatus: String(tc?.status || (tc?.output?.error ? 'error' : 'done')),
          toolArgs: tc?.arguments || {},
          toolOutput: tc?.output || null,
          jobRef: matchedJob || null,
        })
      })
    } else if (jobs.length) {
      jobs.forEach((jref: Record<string, any>, idx: number) => {
        list.push({
          key: `${m.id}-job-${idx}`,
          callId: String(jref.id || ''),
          msgId: String(m.id || ''),
          userPrompt: latestUserPrompt,
          agentModel: String(m.model || activeAgentSession.value?.model || ''),
          thinkingSeconds: Number(m.thinking_seconds || 0),
          toolName: jref.media_type === 'video' ? 'generate_video' : 'generate_image',
          toolStatus: 'done',
          toolArgs: { prompt: jref.prompt, model: jref.model },
          toolOutput: { ok: true, job_id: jref.id, model: jref.model },
          jobRef: jref,
        })
      })
    }
  }
  return list
})

const hasRunningInspectorJob = computed(() => (
  inspectorEntries.value.some((e) => {
    if (e.toolStatus === 'awaiting_approval') return true
    const jid = e.jobRef?.id || e.toolOutput?.job_id || ''
    const j = jid ? agentJobsById[jid] : null
    return e.toolStatus === 'running' || ['queued', 'running'].includes(String(j?.status || ''))
  })
))

watch(
  () => [activeAgentSession.value?.id || '', inspectorEntries.value.length] as const,
  ([newSid, newLen], [oldSid, oldLen]) => {
    if (!newLen) {
      agentInspectorOpen.value = false
      agentInspectorIndex.value = 0
      return
    }
    if (newSid !== oldSid) {
      agentInspectorIndex.value = newLen - 1
      agentInspectorOpen.value = true
    } else if (newLen > (oldLen || 0)) {
      agentInspectorIndex.value = newLen - 1
      agentInspectorOpen.value = true
    } else if (agentInspectorIndex.value >= newLen) {
      agentInspectorIndex.value = newLen - 1
    }
  },
)

function focusInspectorTool(msgId: string, toolIdx: number) {
  const key = `${msgId}-tc-${toolIdx}`
  const found = inspectorEntries.value.findIndex((e) => e.key === key)
  if (found >= 0) agentInspectorIndex.value = found
  agentInspectorOpen.value = true
}

function openInspectorInWorkbench(entry: InspectorEntry) {
  const promptText = String(entry.jobRef?.prompt || entry.toolArgs?.prompt || '').trim()
  mobileStudioPane.value = 'controls'
  if (entry.toolName === 'generate_video') {
    videoForm.prompt = promptText
    void switchView('video')
  } else {
    form.prompt = promptText
    void switchView('create')
  }
}

function primeVideoThumb(event: Event) {
  const el = event.target as HTMLVideoElement | null
  if (el && el.paused && el.currentTime < 0.1 && Number.isFinite(el.duration) && el.duration > 0.2) {
    try { el.currentTime = 0.2 } catch {}
  }
}

function extractJobProgressPercent(targetJob: Record<string, any> | null | undefined): number {
  const raw = targetJob?.progress
  if (!Array.isArray(raw)) return 0
  for (let i = raw.length - 1; i >= 0; i -= 1) {
    const line = String(raw[i] || '')
    if (line.startsWith('[downloading]')) return 98
    const match = line.match(/progress=(\d+(?:\.\d+)?)%/)
    if (match) {
      const pct = Math.round(Number(match[1]))
      if (Number.isFinite(pct) && pct >= 0) return Math.min(99, pct)
    }
  }
  return 0
}

function syncReplacedSessionJobInMemory(oldJobId: string, created: Job) {
  if (!oldJobId || !activeAgentSession.value?.messages) return
  for (const m of activeAgentSession.value.messages) {
    if (Array.isArray(m.jobs)) {
      for (const jref of m.jobs) {
        if (jref?.id === oldJobId) {
          jref.id = created.id
          jref.model = created.model
        }
      }
    }
    if (Array.isArray(m.tool_calls)) {
      for (const tc of m.tool_calls) {
        if (tc?.output?.job_id === oldJobId) {
          tc.output.job_id = created.id
          tc.output.model = created.model
          tc.output.status = created.status
        }
      }
    }
  }
}

async function resumeFailedAgentVideoJob(jref: Record<string, any>, failedJob: Record<string, any>) {
  const oldJobId = String(failedJob?.id || jref?.id || '')
  const resumeTaskId = String(failedJob?.remote_task_id || '').trim()
  const promptText = String(failedJob?.prompt || jref?.prompt || '').trim()
  if (!oldJobId || !resumeTaskId || !promptText || rerunningInspectorJob.value) return
  try {
    rerunningInspectorJob.value = true
    const targetModel = String(failedJob?.model || jref?.model || videoForm.model || allVideoModels.value[0] || 'seedance2.5')
    const spec = videoModelSpec(targetModel)
    const rawRatio = String(failedJob?.aspect_ratio || '')
    const ratio = spec.ratios.includes(rawRatio) ? rawRatio : (spec.ratios[0] || '16:9')
    const rawRes = String(failedJob?.resolution || '')
    const res = spec.resolutions.includes(rawRes) ? rawRes : (spec.resolutions.includes('720p') ? '720p' : spec.resolutions[0])
    const sec = Math.max(spec.min_seconds, Math.min(spec.max_seconds, Number(failedJob?.seconds || spec.default_seconds)))
    const created: Job = await api('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        media_type: 'video',
        model: targetModel,
        prompt: promptText,
        aspect_ratio: ratio,
        resolution: res,
        seconds: sec,
        resume_task_id: resumeTaskId,
        filename: 'agent-video',
        ...(activeAgentSession.value?.id ? { session_id: activeAgentSession.value.id, replace_job_id: oldJobId } : {}),
      }),
    })
    agentJobsById[created.id] = created
    syncReplacedSessionJobInMemory(oldJobId, created)
    upsertJobHistory(created)
    startPollingJob(created.id)
    showToast('success', '已连接云端任务续取成片（免重复扣费）')
  } catch (error: any) {
    showToast('error', error.message)
  } finally {
    rerunningInspectorJob.value = false
  }
}

async function rerunInspectorEntry(entry: InspectorEntry) {
  const existingJobId = String(entry.jobRef?.id || entry.toolOutput?.job_id || '')
  const prevJob = existingJobId ? agentJobsById[existingJobId] : null
  const promptText = String(prevJob?.prompt || entry.jobRef?.prompt || entry.toolArgs?.prompt || '').trim()
  if (!promptText || rerunningInspectorJob.value) return
  try {
    rerunningInspectorJob.value = true
    let created: Job
    let resumed = false
    if (entry.toolName === 'generate_video') {
      const resumeTaskId = prevJob?.status === 'failed' && prevJob?.remote_task_id
        ? String(prevJob.remote_task_id).trim()
        : ''
      resumed = Boolean(resumeTaskId)
      const targetModel = String(
        prevJob?.model
        || entry.toolOutput?.model
        || entry.toolArgs?.model
        || videoForm.model
        || allVideoModels.value[0]
        || 'seedance2.5',
      )
      const spec = videoModelSpec(targetModel)
      const rawRatio = String(prevJob?.aspect_ratio || entry.toolOutput?.aspect_ratio || entry.toolArgs?.aspect_ratio || '')
      const ratio = spec.ratios.includes(rawRatio) ? rawRatio : (spec.ratios[0] || '16:9')
      const rawRes = String(prevJob?.resolution || entry.toolOutput?.resolution || entry.toolArgs?.resolution || '')
      const res = spec.resolutions.includes(rawRes) ? rawRes : (spec.resolutions.includes('720p') ? '720p' : spec.resolutions[0])
      const sec = Math.max(
        spec.min_seconds,
        Math.min(spec.max_seconds, Number(prevJob?.seconds || entry.toolOutput?.seconds || entry.toolArgs?.seconds || spec.default_seconds)),
      )
      const targetConnId = String(
        prevJob?.connection_id
        || entry.toolOutput?.connection_id
        || entry.toolArgs?.connection_id
        || videoForm.connection_id
        || '',
      )
      created = await api('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          media_type: 'video',
          model: targetModel,
          ...(targetConnId ? { connection_id: targetConnId } : {}),
          prompt: promptText,
          aspect_ratio: ratio,
          resolution: res,
          seconds: sec,
          filename: 'agent-video',
          ...(resumeTaskId ? { resume_task_id: resumeTaskId } : {}),
          ...(activeAgentSession.value?.id && existingJobId
            ? { session_id: activeAgentSession.value.id, replace_job_id: existingJobId }
            : {}),
        }),
      })
    } else {
      const targetModel = String(
        prevJob?.model
        || entry.toolOutput?.model
        || entry.toolArgs?.model
        || form.model
        || allModels.value[0]
        || 'gpt-image-2',
      )
      const targetConnId = String(
        prevJob?.connection_id
        || entry.toolOutput?.connection_id
        || entry.toolArgs?.connection_id
        || form.connection_id
        || '',
      )
      created = await api('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          media_type: 'image',
          model: targetModel,
          ...(targetConnId ? { connection_id: targetConnId } : {}),
          prompt: promptText,
          size: String(prevJob?.size || '1024x1024'),
          count: Math.max(1, Number(prevJob?.count || entry.toolArgs?.count || 1)),
          concurrency: 1,
          filename: 'agent-image',
          ...(activeAgentSession.value?.id && existingJobId
            ? { session_id: activeAgentSession.value.id, replace_job_id: existingJobId }
            : {}),
        }),
      })
    }
    agentJobsById[created.id] = created
    if (existingJobId) syncReplacedSessionJobInMemory(existingJobId, created)
    if (entry.jobRef) {
      entry.jobRef.id = created.id
      entry.jobRef.model = created.model
    }
    if (entry.toolOutput) {
      entry.toolOutput.job_id = created.id
      entry.toolOutput.model = created.model
      entry.toolOutput.status = created.status
    }
    upsertJobHistory(created)
    startPollingJob(created.id)
    showToast('success', resumed ? '已连接云端任务续取成片（免重复扣费）' : `已使用 ${created.model} 重新提交任务`)
  } catch (error: any) {
    showToast('error', error.message)
  } finally {
    rerunningInspectorJob.value = false
  }
}

// Agent Helpers (Sidebar, Thinking, Markdown Prose, Tool Badges)
function toggleAgentSidebar() {
  agentSidebarOpen.value = !agentSidebarOpen.value
  try { window.localStorage.setItem(sidebarStorageKey, agentSidebarOpen.value ? '1' : '0') } catch {}
}

function isThinkExpanded(msg: Record<string, any>) {
  if (msg.id in thinkExpandedMap) return thinkExpandedMap[msg.id]
  return msg.status === 'streaming' && !msg.thinking_done
}

function toggleThink(msg: Record<string, any>) {
  if (!msg.thinking) return
  thinkExpandedMap[msg.id] = !isThinkExpanded(msg)
}

function toggleAgentApprovalMode() {
  agentApprovalMode.value = agentApprovalMode.value === 'manual' ? 'auto' : 'manual'
  try { window.localStorage.setItem(approvalStorageKey, agentApprovalMode.value) } catch {}
  showToast('info', agentApprovalMode.value === 'auto' ? '已切换为自动执行工具（免询问）' : '已切换为手动审批（执行前可选模型与参数）')
}

async function handleApproveToolCall(payload: { callId: string; decision: 'approve' | 'reject'; arguments: Record<string, any>; switchToAuto: boolean }) {
  const sid = activeAgentSession.value?.id
  if (!sid || approvingToolCall.value) return
  try {
    approvingToolCall.value = true
    if (payload.switchToAuto) {
      agentApprovalMode.value = 'auto'
      try { window.localStorage.setItem(approvalStorageKey, 'auto') } catch {}
    }
    const sess = await api(`/api/agent/sessions/${sid}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        call_id: payload.callId,
        decision: payload.decision,
        arguments: payload.arguments,
        auto_approve: payload.switchToAuto || agentApprovalMode.value === 'auto',
      }),
    })
    activeAgentSession.value = sess
    for (const msg of sess.messages || []) {
      for (const jref of msg.jobs || []) {
        if (jref.id) void refreshAgentJobCard(jref.id)
      }
    }
    if (sess.status === 'running') {
      sendingAgent.value = true
      void pollAgentSession(sid)
    } else {
      sendingAgent.value = false
      await Promise.all([loadAgentSessions(), loadJobHistory(true), loadBoardAssets()])
    }
  } catch (error: any) {
    showToast('error', error.message)
  } finally {
    approvingToolCall.value = false
  }
}

function formatToolCallSummary(tc: Record<string, any>) {
  const name = String(tc?.name || '')
  const args = tc?.arguments || {}
  const st = String(tc?.status || '')
  if (name === 'web_search') {
    const q = String(args?.query || '').trim().slice(0, 22)
    const cnt = Number(tc?.output?.count ?? tc?.output?.results?.length ?? 0)
    if (st === 'running') return q ? `正在联网搜索「${q}」…` : '正在实时联网搜索…'
    if (st === 'error') return `联网搜索异常`
    return q ? `已联网搜索「${q}」${cnt ? ` (${cnt} 条)` : ''}` : `已完成联网搜索${cnt ? ` (${cnt} 条)` : ''}`
  }
  if (name === 'fetch_webpage') {
    const u = String(tc?.output?.title || args?.url || '').trim().slice(0, 24)
    if (st === 'running') return `正在读取网页正文…`
    if (st === 'error') return `网页读取失败`
    return u ? `已读取网页：${u}` : '已读取网页正文'
  }
  if (name === 'search_prompt_library') {
    const kw = String(args?.keyword || '').trim().slice(0, 18)
    const cnt = Number(tc?.output?.count ?? tc?.output?.prompts?.length ?? 0)
    if (st === 'running') return `正在检索词库模板…`
    return kw ? `已检索词库「${kw}」(${cnt} 条)` : `已检索内置词库 (${cnt} 条)`
  }
  const label = name === 'generate_image'
    ? '生图工具'
    : name === 'generate_video'
      ? '视频生成工具'
      : name === 'list_studio_assets'
        ? '作品检索工具'
        : name === 'command_execution' || name === 'Bash' || name === 'run_command'
          ? '终端命令'
          : (name || '工作台工具')
  if (st === 'awaiting_approval') return `待确认${label}模型与参数`
  if (st === 'rejected') return `已取消${label}调用`
  if (st === 'running') return `正在调用${label}…`
  if (st === 'error') return `${label}异常：${tc?.output?.error || '调用未成功'}`
  const fmt = String(args?.output_format || tc?.output?.output_format || '').toUpperCase()
  const targetModel = tc?.output?.model || args?.model || ''
  const suffix = [targetModel, fmt && fmt !== 'AUTO' ? fmt : ''].filter(Boolean).join(' / ')
  return suffix ? `已调用${label} (${suffix})` : `已调用${label}`
}

async function onProseClick(event: MouseEvent) {
  const target = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.ka-md-copy-btn')
  if (!target) return
  const encoded = target.getAttribute('data-copy-code') || ''
  if (!encoded) return
  try {
    await navigator.clipboard.writeText(decodeURIComponent(encoded))
    const prev = target.textContent
    target.textContent = '已复制'
    setTimeout(() => {
      if (target.textContent === '已复制') target.textContent = prev || '复制'
    }, 1600)
  } catch {}
}

function assetById(id: string) {
  return uploadedAgentAssets[id] || boardAssets.value.find((a) => a.id === id)
}

function retryFailedAgentJob(jref: Record<string, any>) {
  if (jref.media_type === 'video') {
    videoForm.prompt = String(jref.prompt || '')
    void switchView('video')
  } else {
    form.prompt = String(jref.prompt || '')
    void switchView('create')
  }
}

// Runtime
async function getRuntime() {
  if (studioRuntime) return studioRuntime
  runtimePromise ||= createStudioRuntime(token)
  studioRuntime = await runtimePromise
  runtimeMode.value = studioRuntime.mode
  return studioRuntime
}

async function api(path: string, options: RequestInit = {}) {
  return (await getRuntime()).request(path, options)
}

function syncSelectedModels() {
  if (!hasAnyReadyKey.value) {
    agentModel.value = ''
    agentConnectionId.value = ''
    form.model = ''
    form.connection_id = ''
    videoForm.model = ''
    videoForm.connection_id = ''
    return
  }

  const imgOpts = imageModelSelectOptions.value
  if (imgOpts.length) {
    const exactHit = form.model && imgOpts.find((o) => (
      (form.connection_id && String(o.value) === encodeScopedModel(form.connection_id, form.model))
      || (!form.connection_id && o.label === form.model)
    ))
    if (exactHit) {
      form.connection_id = exactHit.groupId || form.connection_id
      form.model = exactHit.label
    } else {
      const preferredOrder = ['gpt-image-2.5', 'gpt-image-2', 'seedream-5.5', 'nano-banana-pro']
      const picked = preferredOrder.map((m) => imgOpts.find((o) => o.label === m)).find(Boolean) || imgOpts[0]
      form.connection_id = picked.groupId || ''
      form.model = picked.label
      normalizeModel()
    }
  } else {
    form.model = ''
  }

  const vidOpts = videoModelSelectOptions.value
  if (vidOpts.length) {
    const exactVid = videoForm.model && vidOpts.find((o) => (
      (videoForm.connection_id && String(o.value) === encodeScopedModel(videoForm.connection_id, videoForm.model))
      || (!videoForm.connection_id && o.label === videoForm.model)
    ))
    if (exactVid) {
      videoForm.connection_id = exactVid.groupId || videoForm.connection_id
      videoForm.model = exactVid.label
    } else {
      const preferredVidOrder = ['seedance2.5', 'seedance2.5-flash', 'seedance2.0', 'wan-3.0']
      const pickedVid = preferredVidOrder.map((m) => vidOpts.find((o) => o.label === m)).find(Boolean) || vidOpts[0]
      videoForm.connection_id = pickedVid.groupId || ''
      videoForm.model = pickedVid.label
      normalizeVideoModel()
    }
  } else {
    videoForm.model = ''
  }

  const chatOpts = agentModelSelectOptions.value
  if (chatOpts.length) {
    const exactChat = agentModel.value && chatOpts.find((o) => (
      (agentConnectionId.value && String(o.value) === encodeScopedModel(agentConnectionId.value, agentModel.value))
      || (!agentConnectionId.value && o.label === agentModel.value)
    ))
    if (exactChat) {
      agentConnectionId.value = exactChat.groupId || agentConnectionId.value
      agentModel.value = exactChat.label
    } else {
      const toolCapable = chatOpts.filter((o) => o.label.toLowerCase() !== 'gpt-6' && !String(getCatalogModel(o.label)?.description || '').includes('不支持工具'))
      const preferredChatOrder = ['gpt-6-astra', 'gpt-6.2-astra', 'gpt-5.6-sol']
      const pickedChat = preferredChatOrder.map((m) => toolCapable.find((o) => o.label === m)).find(Boolean) || toolCapable[0] || chatOpts[0]
      agentConnectionId.value = pickedChat.groupId || ''
      agentModel.value = pickedChat.label
    }
  } else {
    agentModel.value = ''
  }
}

async function refreshPlatformConnections() {
  applySettings(await api('/api/platform/connections/refresh', { method: 'POST' }))
}
defineExpose({ refreshPlatformConnections })

async function loadSettings() {
  try {
    const data = await api('/api/settings')
    applySettings(data)
  } catch (error: any) {
    showToast('error', error.message)
  }
}

async function loadStorage() {
  try {
    const data = await api('/api/storage')
    Object.assign(storageStatus, data)
    storageDraftPath.value = storageStatus.output_dir
  } catch {}
}

async function loadCatalog() {
  try {
    const cat = await api('/api/catalog')
    catalogModels.value = Array.isArray(cat.models) ? cat.models : []
    updateDynamicModelCatalog(catalogModels.value)
  } catch {}
}

async function loadBoardAssets() {
  try {
    const page = await api('/api/gallery?offset=0&limit=24&sort=created_desc&media_type=all')
    boardAssets.value = page.items || []
  } catch {}
}

// Settings
function openSettings(tab: SettingsTab = 'connections') {
  settingsSection.value = tab
  if (settingsStatus.active_connection_id) selectConnectionEditor(settingsStatus.active_connection_id)
  else startNewConnection()
  if (tab === 'updates' && !updateStatus.checked && !updateStatus.checking) void checkForUpdates(false)
  connectionOpen.value = true
}

function closeConnection() {
  connectionOpen.value = false
}

function fillConnectionForm(connection: ConnectionProfile | null) {
  connectionForm.name = connection?.name || ''
  connectionForm.base_url = connection?.base_url || 'https://api.klong.lat'
  connectionForm.api_key = ''
  connectionForm.default_model = connection?.default_model || 'gpt-image-2'
  connectionForm.m2a_protocol = Boolean(connection?.m2a_protocol)
  testedModels.value = []
  testedVideoModels.value = []
  testedChatModels.value = []
  testedAllModels.value = []
  testedDetectedGroups.value = []
}

function selectConnectionEditor(connectionId: string) {
  const conn = connections.value.find((c) => c.id === connectionId) || null
  editingConnectionId.value = conn?.id || ''
  fillConnectionForm(conn)
}

function startNewConnection() {
  editingConnectionId.value = ''
  fillConnectionForm(null)
}

function applySettings(data: any) {
  Object.assign(settingsStatus, data)
  if (!form.connection_id && data.active_connection_id) {
    form.connection_id = data.active_connection_id
  }
  syncSelectedModels()
}

async function testConnection() {
  try {
    testingConnection.value = true
    const result = await api('/api/settings/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...connectionForm, connection_id: editingConnectionId.value }),
    })
    testedModels.value = Array.from(new Set((result.models || []).map(String).filter(Boolean)))
    testedVideoModels.value = Array.from(new Set((result.video_models || []).map(String).filter(Boolean)))
    testedChatModels.value = Array.from(new Set((result.chat_models || []).map(String).filter(Boolean)))
    testedAllModels.value = Array.from(new Set((result.all_models || result.models || []).map(String).filter(Boolean)))
    testedDetectedGroups.value = Array.from(new Set((result.detected_groups || []).map(String).filter(Boolean)))
    if (testedDetectedGroups.value.length && (!connectionForm.name || connectionForm.name.includes('默认连接') || connectionForm.name.startsWith('小恐龙'))) {
      connectionForm.name = testedDetectedGroups.value[0]
    }
    if (testedAllModels.value.length && !testedAllModels.value.includes(connectionForm.default_model)) {
      connectionForm.default_model = testedModels.value[0] || testedVideoModels.value[0] || testedChatModels.value[0] || testedAllModels.value[0]
    }
    showToast('success', `同步成功：生图 ${testedModels.value.length} / 视频 ${testedVideoModels.value.length} / 对话 ${testedChatModels.value.length}`)
  } catch (error: any) {
    showToast('error', error.message)
  } finally {
    testingConnection.value = false
  }
}

async function saveConnection() {
  try {
    savingConnection.value = true
    const wasUnconfigured = !hasAnyReadyKey.value
    const isNew = !editingConnectionId.value

    if (connectionForm.api_key.trim() || (!testedAllModels.value.length && editingConnection.value?.key_configured && !(editingConnection.value?.all_models?.length))) {
      const result = await api('/api/settings/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...connectionForm, connection_id: editingConnectionId.value }),
      })
      testedModels.value = Array.from(new Set((result.models || []).map(String).filter(Boolean)))
      testedVideoModels.value = Array.from(new Set((result.video_models || []).map(String).filter(Boolean)))
      testedChatModels.value = Array.from(new Set((result.chat_models || []).map(String).filter(Boolean)))
      testedAllModels.value = Array.from(new Set((result.all_models || result.models || []).map(String).filter(Boolean)))
      testedDetectedGroups.value = Array.from(new Set((result.detected_groups || []).map(String).filter(Boolean)))
    }

    const autoGroupName = (() => {
      const base = testedDetectedGroups.value[0]
      if (!base) return ''
      const otherNames = new Set(
        connections.value
          .filter((c) => c.id !== editingConnectionId.value)
          .map((c) => String(c.name || '').trim()),
      )
      if (!otherNames.has(base)) return base
      let seq = 2
      while (otherNames.has(`${base} ${seq}`)) seq += 1
      return `${base} ${seq}`
    })()

    const finalName = connectionForm.name.trim()
      || autoGroupName
      || (connections.value.length ? `密钥 ${connections.value.length + 1}` : '默认密钥')
    const finalDefaultModel = testedModels.value[0]
      || testedVideoModels.value[0]
      || testedChatModels.value[0]
      || testedAllModels.value[0]
      || connectionForm.default_model
      || 'gpt-image-2'

    const path = isNew ? '/api/connections' : `/api/connections/${editingConnectionId.value}`
    const data = await api(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...connectionForm,
        name: finalName,
        default_model: finalDefaultModel,
        activate: isNew,
        ...(testedAllModels.value.length ? {
          models: testedModels.value,
          video_models: testedVideoModels.value,
          chat_models: testedChatModels.value,
          all_models: testedAllModels.value,
          detected_groups: testedDetectedGroups.value,
        } : {}),
      }),
    })
    applySettings(data)
    const saved = isNew ? data.active_connection : data.connections?.find((c: ConnectionProfile) => c.id === editingConnectionId.value)
    selectConnectionEditor(saved?.id || data.active_connection_id)
    showToast('success', '密钥已保存并同步模型')
    if (wasUnconfigured) closeConnection()
  } catch (error: any) {
    showToast('error', error.message)
  } finally {
    savingConnection.value = false
  }
}

async function deleteConnection() {
  const connection = editingConnection.value
  if (!connection || connection.readonly) return
  if (!await requestConfirmation({ title: `删除“${connection.name}”？`, message: '该分组连接与保存的密钥将被移除。', confirmLabel: '删除', tone: 'danger' })) return
  try {
    savingConnection.value = true
    const data = await api(`/api/connections/${connection.id}/delete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    applySettings(data)
    if (data.active_connection_id) selectConnectionEditor(data.active_connection_id)
    else startNewConnection()
    showToast('success', '连接已删除')
  } catch (error: any) {
    showToast('error', error.message)
  } finally {
    savingConnection.value = false
  }
}

// Storage
async function storageAction(payload: Record<string, unknown>) {
  return api('/api/storage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
}
async function chooseStorageFolder() {
  try {
    storageBusy.value = true
    const data = await storageAction({ action: 'pick' })
    Object.assign(storageStatus, data)
    if (data.selected_path) storageDraftPath.value = data.selected_path
  } finally {
    storageBusy.value = false
  }
}
async function saveStorageFolder() {
  try {
    storageBusy.value = true
    const data = await storageAction({ action: 'set', output_dir: storageDraftPath.value.trim() })
    Object.assign(storageStatus, data)
    storageDraftPath.value = storageStatus.output_dir
    await Promise.all([resetGallery(), loadBoardAssets()])
    showToast('success', '目录已更新')
  } catch (error: any) {
    showToast('error', error.message)
  } finally {
    storageBusy.value = false
  }
}
async function resetStorageFolder() {
  try {
    storageBusy.value = true
    const data = await storageAction({ action: 'reset' })
    Object.assign(storageStatus, data)
    storageDraftPath.value = storageStatus.output_dir
    await Promise.all([resetGallery(), loadBoardAssets()])
    showToast('success', '已恢复默认目录')
  } finally {
    storageBusy.value = false
  }
}
async function openStorageFolder() {
  try { await storageAction({ action: 'open' }) } catch {}
}
async function persistBrowserStorage() {
  try {
    storageBusy.value = true
    Object.assign(storageStatus, await storageAction({ action: 'persist' }))
  } finally {
    storageBusy.value = false
  }
}
async function clearBrowserWorkspace() {
  if (!await requestConfirmation({ title: '清空浏览器作品？', message: '已保存的密钥不受影响。', confirmLabel: '清空', tone: 'danger' })) return
  try {
    storageBusy.value = true
    Object.assign(storageStatus, await storageAction({ action: 'clear' }))
    await Promise.all([resetGallery(), loadBoardAssets()])
  } finally {
    storageBusy.value = false
  }
}

// Files
function normalizedInputFile(file: File) {
  const declared = String(file.type || '').toLowerCase()
  if (INPUT_IMAGE_TYPES.has(declared)) return file
  const ext = file.name.split('.').pop()?.toLowerCase()
  const inferred = ext === 'png' ? 'image/png' : ['jpg', 'jpeg'].includes(ext || '') ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ''
  return inferred ? new File([file], file.name, { type: inferred, lastModified: file.lastModified }) : null
}

function addInputFiles(files: Iterable<File>) {
  let remaining = MAX_INPUT_IMAGES - inputImages.value.length
  const additions: ReferenceImage[] = []
  for (const candidate of files) {
    const file = normalizedInputFile(candidate)
    if (!file || !file.size || file.size > MAX_INPUT_BYTES || remaining <= 0) continue
    additions.push({ id: `ref-${Date.now()}-${++inputImageSequence}`, file, previewUrl: URL.createObjectURL(file), name: file.name })
    remaining -= 1
  }
  if (additions.length) inputImages.value = [...inputImages.value, ...additions]
}

function onImageFilePick(event: Event) {
  const el = event.target as HTMLInputElement
  addInputFiles(Array.from(el.files || []))
  el.value = ''
}

function onImageDrop(event: DragEvent) {
  addInputFiles(Array.from(event.dataTransfer?.files || []))
}

function clearMaskImage() {
  if (maskPreviewUrl.value) URL.revokeObjectURL(maskPreviewUrl.value)
  maskPreviewUrl.value = ''
  maskFile.value = null
}

function onMaskFilePick(event: Event) {
  const el = event.target as HTMLInputElement
  const first = Array.from(el.files || []).map(normalizedInputFile).find(Boolean)
  el.value = ''
  if (!first) return
  clearMaskImage()
  maskFile.value = first
  maskPreviewUrl.value = URL.createObjectURL(first)
}

function clearVideoLastFrame() {
  if (videoLastFramePreview.value) URL.revokeObjectURL(videoLastFramePreview.value)
  videoLastFramePreview.value = ''
  videoLastFrameFile.value = null
}

function onVideoLastFramePick(event: Event) {
  const el = event.target as HTMLInputElement
  const first = Array.from(el.files || []).map(normalizedInputFile).find(Boolean)
  el.value = ''
  if (!first) return
  clearVideoLastFrame()
  videoLastFrameFile.value = first
  videoLastFramePreview.value = URL.createObjectURL(first)
  if (String(videoForm.model || '').toLowerCase() === 'grok-imagine-video-1.5' && videoForm.resolution === '1080p') {
    videoForm.resolution = '720p'
  }
}

function clearInputImages() {
  inputImages.value.forEach((img) => URL.revokeObjectURL(img.previewUrl))
  inputImages.value = []
  clearMaskImage()
}

function removeInputImage(id: string) {
  const found = inputImages.value.find((i) => i.id === id)
  if (found) URL.revokeObjectURL(found.previewUrl)
  inputImages.value = inputImages.value.filter((i) => i.id !== id)
}

function clearVideoLocalFile() {
  videoLocalFiles.value.forEach((item) => URL.revokeObjectURL(item.previewUrl))
  videoLocalFiles.value = []
}

function removeVideoLocalFile(id: string) {
  const found = videoLocalFiles.value.find((i) => i.id === id)
  if (found) URL.revokeObjectURL(found.previewUrl)
  videoLocalFiles.value = videoLocalFiles.value.filter((i) => i.id !== id)
}

function onVideoFilePick(event: Event) {
  const el = event.target as HTMLInputElement
  const picked = Array.from(el.files || []).map(normalizedInputFile).filter((f): f is File => Boolean(f))
  el.value = ''
  if (!picked.length) return
  const used = videoLocalFiles.value.length + (videoReferenceAsset.value ? 1 : 0)
  const room = Math.max(0, maxVideoRefImages.value - used)
  for (const f of picked.slice(0, room)) {
    videoLocalFiles.value.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: f.name,
      file: f,
      previewUrl: URL.createObjectURL(f),
    })
  }
  if (String(videoForm.model || '').toLowerCase() === 'grok-imagine-video-1.5' && videoForm.resolution === '1080p' && (videoLocalFiles.value.length + (videoReferenceAsset.value ? 1 : 0)) > 1) {
    videoForm.resolution = '720p'
  }
}

function insertVideoRefTag() {
  const isH3 = videoForm.model.toLowerCase() === 'minimax-h3'
  const tag = isH3 ? '<Picture 1>' : '@图1'
  if (!videoForm.prompt.includes(tag)) {
    videoForm.prompt = `${videoForm.prompt}${videoForm.prompt && !videoForm.prompt.endsWith(' ') ? ' ' : ''}${tag} `
  }
}

// Image Job
const netPrefsStorageKey = accountStorageKey('klong-studio-net-prefs-v1')
const initialNetPrefs = (() => {
  try { return JSON.parse(window.localStorage.getItem(netPrefsStorageKey) || '{}') || {} } catch { return {} }
})()
const requestTimeout = ref<number>((Number(initialNetPrefs.timeout) >= 60 && Number(initialNetPrefs.timeout) <= 1800) ? Number(initialNetPrefs.timeout) : 600)
const networkRetries = ref<number>([0, 1, 2].includes(Number(initialNetPrefs.retries)) ? Number(initialNetPrefs.retries) : 1)
const concurrencyMode = ref<string>(['auto', '1', '2', 'all'].includes(String(initialNetPrefs.concurrencyMode)) ? String(initialNetPrefs.concurrencyMode) : 'auto')

function saveNetPrefs() {
  try {
    window.localStorage.setItem(netPrefsStorageKey, JSON.stringify({
      timeout: requestTimeout.value,
      retries: networkRetries.value,
      concurrencyMode: concurrencyMode.value,
    }))
  } catch {}
}

function setRequestTimeout(v: number) {
  requestTimeout.value = (Number.isFinite(v) && v >= 60 && v <= 1800) ? Math.round(v) : 600
  saveNetPrefs()
}

function setNetworkRetries(v: number) {
  networkRetries.value = [0, 1, 2].includes(v) ? v : 1
  saveNetPrefs()
}

watch(concurrencyMode, () => saveNetPrefs())

function recommendedImageConcurrency(_modelId: string, count: number): number {
  return Math.max(1, Math.min(Number(count) || 1, 8))
}

function resolveConcurrencyChoice(modelId: string, count: number, mode: string): number {
  const c = Math.max(1, Number(count) || 1)
  if (mode === '1') return 1
  if (mode === '2') return Math.min(c, 2)
  if (mode === 'all') return c
  return recommendedImageConcurrency(modelId, c)
}

function normalizeModel() {
  const qualities = modelQualityOptions(form.model)
  if (qualities.length && !qualities.includes(form.quality)) {
    form.quality = qualities.includes('auto') ? 'auto' : (qualities.includes('medium') ? 'medium' : qualities[0])
  }
  if (!isGptImage26Model(form.model) && ['gif', 'svg'].includes(form.output_format)) {
    form.output_format = 'auto'
  }
  if (String(form.model || '').toLowerCase().startsWith('grok-imagine-image')) {
    form.count = 1
  }
  form.concurrency = recommendedImageConcurrency(form.model, Math.max(1, Number(form.count) || 1))
}

function startNewCreation() {
  job.value = null
  submitting.value = false
  elapsed.value = 0
  clearInputImages()
  form.prompt = ''
  mobileStudioPane.value = 'controls'
}

function onPickImageHistory(jobId: string) {
  if (!jobId) {
    job.value = null
    return
  }
  const found = imageHistoryItems.value.find((i) => i.id === jobId)
  if (found) void restoreHistoryJob(found)
}

function fileData(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('读取图片失败'))
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
}

async function createJob() {
  try {
    if (!hasAnyReadyKey.value) {
      openSettings('connections')
      showToast('warning', '请先配置 API 密钥')
      return
    }
    if (!form.model) {
      openSettings('connections')
      showToast('warning', '当前密钥暂无可用图像模型，请添加生图密钥')
      return
    }
    submitting.value = true
    const count = Math.max(1, Number(form.count) || 1)
    const qualities = modelQualityOptions(form.model)
    if (isNanoBananaModel(form.model)) form.size = normalizeNanoBananaSize(form.size)
    else if (!isExactImageModel(form.model)) form.size = constrainImageSizeValue(form.size)
    const inputImageData = await Promise.all(inputImages.value.map((img) => fileData(img.file)))
    if (inputImageData.length && form.output_format === 'svg') {
      form.output_format = 'auto'
    }
    const maskImageData = (maskFile.value && inputImageData.length && !['gif', 'svg'].includes(form.output_format))
      ? await fileData(maskFile.value)
      : ''
    const created: Job = await api('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        media_type: 'image',
        aspect_ratio: (isGeminiModel.value || !form.size) ? form.aspect_ratio : '',
        image_size: (isGeminiModel.value || !form.size) ? form.image_size : '',
        quality: (qualities.length && form.quality !== 'auto') ? form.quality : '',
        count,
        concurrency: resolveConcurrencyChoice(form.model, count, concurrencyMode.value),
        timeout: requestTimeout.value,
        retries: networkRetries.value,
        input_images: inputImageData,
        ...(maskImageData ? { mask_image: maskImageData } : {}),
        ...(form.output_format === 'gif'
          ? {
              ...(Number(form.frame_count) > 0 ? { frame_count: Number(form.frame_count) } : {}),
              ...(Number(form.frame_duration_ms) > 0 ? { frame_duration_ms: Number(form.frame_duration_ms) } : {}),
              gif_only: Boolean(form.gif_only),
            }
          : {}),
      }),
    })
    job.value = created
    startedAt.value = Date.now()
    elapsed.value = 0
    mobileStudioPane.value = 'stage'
    upsertJobHistory(created)
    startPollingJob(created.id)
  } catch (error: any) {
    showToast('error', error.message)
    submitting.value = false
  }
}

// Video Job
function normalizeVideoModel() {
  const spec = videoModelSpec(videoForm.model)
  if (!spec.resolutions.includes(videoForm.resolution)) videoForm.resolution = spec.resolutions.includes('720p') ? '720p' : spec.resolutions[0]
  if (!spec.ratios.includes(videoForm.aspect_ratio)) videoForm.aspect_ratio = spec.ratios[0] || '16:9'
  if (!spec.modes.includes(videoForm.task_mode)) videoForm.task_mode = spec.modes[0] || 'generate'
  videoForm.seconds = Math.max(spec.min_seconds, Math.min(spec.max_seconds, Number(videoForm.seconds) || spec.default_seconds))
}

function onPickVideoHistory(jobId: string) {
  if (!jobId) {
    videoJob.value = null
    return
  }
  void (async () => {
    try {
      const restored = await api(`/api/jobs/${jobId}`)
      videoJob.value = restored
      if (restored.prompt) videoForm.prompt = restored.prompt
      if (restored.connection_id) videoForm.connection_id = restored.connection_id
      if (restored.model) {
        videoForm.model = restored.model
        normalizeVideoModel()
      }
      if (restored.aspect_ratio) videoForm.aspect_ratio = restored.aspect_ratio
      if (restored.resolution) videoForm.resolution = restored.resolution
      if (restored.seconds) videoForm.seconds = Number(restored.seconds)
      videoElapsed.value = Math.round(Number(restored.result?.duration_seconds) || 0)
      videoSubmitting.value = ['queued', 'running'].includes(restored.status)
      if (videoSubmitting.value) startPollingJob(restored.id)
    } catch (error: any) {
      showToast('error', error.message)
    }
  })()
}

function reuseVideoAssetPrompt(vid: Record<string, any>) {
  if (vid.prompt) videoForm.prompt = String(vid.prompt)
  if (vid.model) {
    videoForm.model = String(vid.model)
    normalizeVideoModel()
  }
  mobileStudioPane.value = 'controls'
  showToast('info', '已填入该样片的提示词与参数')
}

function resetVideoCreation() {
  videoJob.value = null
  videoSubmitting.value = false
  videoElapsed.value = 0
  videoReferenceAsset.value = null
  clearVideoLocalFile()
  clearVideoLastFrame()
  videoForm.prompt = ''
  videoForm.reference_url = ''
  mobileStudioPane.value = 'controls'
}

async function createVideoJob() {
  try {
    if (!hasAnyReadyKey.value) {
      openSettings('connections')
      showToast('warning', '请先配置 API 密钥')
      return
    }
    if (!videoForm.model) {
      openSettings('connections')
      showToast('warning', '当前密钥暂无可用视频模型，请添加视频密钥')
      return
    }
    normalizeVideoModel()
    videoSubmitting.value = true
    const refs: string[] = []
    for (const vf of videoLocalFiles.value) {
      refs.push(await fileData(vf.file))
    }
    if (!refs.length && videoForm.reference_url.trim()) refs.push(videoForm.reference_url.trim())
    const lastFrameData = (currentVideoSpec.value.supports_last_frame && videoLastFrameFile.value)
      ? await fileData(videoLastFrameFile.value)
      : ''
    const assetIds = videoReferenceAsset.value?.id ? [String(videoReferenceAsset.value.id)] : []
    const created: Job = await api('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        media_type: 'video',
        ...(videoForm.connection_id ? { connection_id: videoForm.connection_id } : {}),
        model: videoForm.model,
        prompt: videoForm.prompt,
        aspect_ratio: videoForm.aspect_ratio,
        resolution: videoForm.resolution,
        seconds: videoForm.seconds,
        task_mode: videoForm.task_mode,
        ...(videoForm.model.toLowerCase() === 'minimax-h3' ? { style: Number(videoForm.style) || 1 } : {}),
        filename: videoForm.filename,
        timeout: requestTimeout.value,
        reference_images: refs,
        reference_asset_ids: assetIds,
        ...(lastFrameData ? { last_frame: lastFrameData } : {}),
      }),
    })
    videoJob.value = created
    videoStartedAt.value = Date.now()
    videoElapsed.value = 0
    mobileStudioPane.value = 'stage'
    upsertJobHistory(created)
    startPollingJob(created.id)
  } catch (error: any) {
    showToast('error', error.message)
    videoSubmitting.value = false
  }
}

// Cross-Mode Handoff
async function sendAssetToVideo(asset: Record<string, any>) {
  closeImageViewer()
  videoJob.value = null
  clearVideoLocalFile()
  videoReferenceAsset.value = asset
  mobileStudioPane.value = 'controls'
  if (!videoForm.prompt.trim() && asset.prompt) {
    videoForm.prompt = `保持画面主体与光影一致，镜头平稳推进：${String(asset.prompt).slice(0, 140)}`
  }
  await switchView('video')
}

async function sendAssetToImage(asset: Record<string, any>) {
  closeImageViewer()
  try {
    const res = await fetch(String(asset.url))
    const blob = await res.blob()
    const file = new File([blob], String(asset.name || 'reference.png'), { type: blob.type || 'image/png' })
    clearInputImages()
    addInputFiles([file])
    if (!form.prompt.trim() && asset.prompt) form.prompt = String(asset.prompt)
    job.value = null
    mobileStudioPane.value = 'controls'
    await switchView('create')
  } catch (error: any) {
    showToast('error', error.message)
  }
}

function sendJobToImage(targetJob: Record<string, any>) {
  const img = targetJob?.result?.images?.[0]
  if (img) void sendAssetToImage({ id: img.id, name: `结果 ${img.index || 1}`, url: img.url, prompt: targetJob.prompt })
}

function sendJobToVideo(targetJob: Record<string, any>) {
  const img = targetJob?.result?.images?.[0]
  if (img) void sendAssetToVideo({ id: img.id, name: `结果 ${img.index || 1}`, url: img.url, remote_url: img.remote_url, prompt: targetJob.prompt })
}

// Agent Actions
async function loadAgentSessions() {
  try {
    const data = await api('/api/agent/sessions')
    agentSessions.value = data.sessions || []
    if (data.setup_prompts && typeof data.setup_prompts === 'object') {
      Object.assign(agentSetupPrompts, data.setup_prompts)
    }
    if (Array.isArray(data.runtimes) && data.runtimes.length) {
      agentRuntimes.value = data.runtimes
      try {
        const savedEngine = window.localStorage.getItem(agentEngineStorageKey) || ''
        if (['codex', 'claude', 'agy'].includes(savedEngine)) {
          const found = agentRuntimes.value.find((r) => r.id === savedEngine && r.available)
          if (found) agentEngine.value = savedEngine as AgentEngineId
        }
      } catch {}
      if (agentEngine.value !== 'api') {
        const cur = agentRuntimes.value.find((r) => r.id === agentEngine.value)
        if (!cur?.available) agentEngine.value = 'api'
      }
    }
    syncSelectedModels()
    syncCliModelAndEffort(agentEngine.value)
  } catch {}
}

function startNewAgentSession() {
  if (agentPollTimer) clearTimeout(agentPollTimer)
  sendingAgent.value = false
  activeAgentSession.value = null
  agentAssetPickerOpen.value = false
  agentInspectorOpen.value = false
  if (typeof window !== 'undefined' && window.innerWidth <= 960) {
    agentSidebarOpen.value = false
  }
}

function onAgentRefClick() {
  if (boardImageAssets.value.length) {
    agentAssetPickerOpen.value = !agentAssetPickerOpen.value
  } else {
    agentFileInput.value?.click()
  }
}

async function uploadAndAttachAgentFiles(rawFiles: File[]) {
  const valid = rawFiles.map(normalizedInputFile).filter((f): f is File => Boolean(f)).slice(0, 8)
  if (!valid.length) return
  try {
    uploadingAgentImage.value = true
    for (const file of valid) {
      const dataUrl = await fileData(file)
      const saved = await api('/api/gallery/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data_url: dataUrl, name: file.name }),
      })
      uploadedAgentAssets[saved.id] = saved
      if (!agentAttachedAssets.value.some((a) => a.id === saved.id)) {
        agentAttachedAssets.value = [...agentAttachedAssets.value, saved]
      }
    }
    agentAssetPickerOpen.value = false
    void loadBoardAssets()
  } catch (error: any) {
    showToast('error', error.message)
  } finally {
    uploadingAgentImage.value = false
  }
}

function onAgentFilePick(event: Event) {
  const el = event.target as HTMLInputElement
  const picked = Array.from(el.files || [])
  el.value = ''
  if (picked.length) void uploadAndAttachAgentFiles(picked)
}

function onAgentDrop(event: DragEvent) {
  agentDragOver.value = false
  const dropped = Array.from(event.dataTransfer?.files || [])
  if (dropped.length) void uploadAndAttachAgentFiles(dropped)
}

function resizeAgentComposer() {
  const el = agentInputEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(150, Math.max(44, el.scrollHeight))}px`
}

function attachAgentAsset(asset: Record<string, any>) {
  if (!agentAttachedAssets.value.some((a) => a.id === asset.id)) {
    agentAttachedAssets.value = [...agentAttachedAssets.value, asset]
  }
  agentAssetPickerOpen.value = false
}

function removeAgentAsset(id: string) {
  agentAttachedAssets.value = agentAttachedAssets.value.filter((a) => a.id !== id)
}

function onAgentKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    if (!isAgentRunning.value && agentDraft.value.trim()) submitAgentTurn()
  }
}

function submitAgentTurn() {
  const text = agentDraft.value.trim()
  if (!text || isAgentRunning.value) return
  const assetIds = agentAttachedAssets.value.map((a) => String(a.id))
  agentDraft.value = ''
  agentAttachedAssets.value = []
  agentAssetPickerOpen.value = false
  void nextTick(() => {
    if (agentInputEl.value) agentInputEl.value.style.height = ''
  })
  void sendAgentMessage({ message: text, assetIds })
}

function scrollAgentToBottom(smooth = true) {
  const el = agentScrollEl.value
  if (!el) return
  el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
}

function isNearBottom() {
  const el = agentScrollEl.value
  if (!el) return true
  return el.scrollHeight - el.scrollTop - el.clientHeight < 140
}

async function stopAgentTurn() {
  const sid = activeAgentSession.value?.id
  if (!sid) {
    sendingAgent.value = false
    return
  }
  if (agentPollTimer) clearTimeout(agentPollTimer)
  try {
    const sess = await api(`/api/agent/sessions/${sid}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    })
    if (sess?.messages) activeAgentSession.value = sess
    sendingAgent.value = false
    await loadAgentSessions()
  } catch (error: any) {
    sendingAgent.value = false
    showToast('error', error.message)
  }
}

async function openAgentSession(sessionId: string) {
  try {
    if (agentPollTimer) clearTimeout(agentPollTimer)
    if (typeof window !== 'undefined' && window.innerWidth <= 960) {
      agentSidebarOpen.value = false
    }
    const sess = await api(`/api/agent/sessions/${sessionId}`)
    activeAgentSession.value = sess
    if (sess?.engine === 'api') {
      agentEngine.value = 'api'
      if (sess.reasoning_effort) agentReasoningEffort.value = String(sess.reasoning_effort)
    } else if (['codex', 'claude', 'agy'].includes(String(sess?.engine || ''))) {
      const rt = agentRuntimes.value.find((r) => r.id === sess.engine && r.available)
      if (rt) {
        agentEngine.value = sess.engine
        syncCliModelAndEffort(sess.engine)
        const savedMsgModel = cleanMsgModelLabel(sess.model)
        if (savedMsgModel) cliAgentModel.value = savedMsgModel
        if (sess.reasoning_effort) agentReasoningEffort.value = String(sess.reasoning_effort)
      }
    }
    sendingAgent.value = sess.status === 'running'
    for (const msg of sess.messages || []) {
      for (const jref of msg.jobs || []) {
        if (jref.id) void refreshAgentJobCard(jref.id)
      }
    }
    void nextTick(() => scrollAgentToBottom(false))
    if (sess.status === 'running') void pollAgentSession(sessionId)
  } catch (error: any) {
    showToast('error', error.message)
  }
}

async function deleteAgentSession(sessionId: string) {
  try {
    if (activeAgentSession.value?.id === sessionId && agentPollTimer) clearTimeout(agentPollTimer)
    await api(`/api/agent/sessions/${sessionId}/delete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    if (activeAgentSession.value?.id === sessionId) {
      activeAgentSession.value = null
      sendingAgent.value = false
    }
    await loadAgentSessions()
  } catch (error: any) {
    showToast('error', error.message)
  }
}

async function refreshAgentJobCard(jobId: string) {
  try {
    const j = await api(`/api/jobs/${jobId}`)
    agentJobsById[jobId] = j
    if (['queued', 'running'].includes(j.status)) startPollingJob(jobId)
  } catch {}
}

async function sendAgentMessage(payload: { message: string; assetIds: string[] }) {
  if (agentEngine.value === 'api') {
    if (!hasAnyReadyKey.value) {
      openSettings('connections')
      showToast('warning', '请先配置 API 密钥')
      return
    }
    if (!agentModel.value) {
      openSettings('connections')
      showToast('warning', '当前密钥暂无可用对话模型，请添加对话密钥')
      return
    }
  } else {
    const rt = agentRuntimes.value.find((r) => r.id === agentEngine.value)
    if (!rt?.available) {
      openCliEngineSetup(agentEngine.value)
      return
    }
  }
  try {
    sendingAgent.value = true
    const sess = await api('/api/agent/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session_id: activeAgentSession.value?.id || '',
        engine: agentEngine.value,
        model: agentEngine.value === 'api' ? agentModel.value : (cliAgentModel.value || activeCliRuntime.value?.default_model || ''),
        reasoning_effort: agentReasoningEffort.value || 'auto',
        connection_id: agentConnectionId.value || '',
        message: payload.message,
        asset_ids: payload.assetIds,
        auto_approve: agentApprovalMode.value === 'auto',
        preferred_image_model: form.model || '',
        preferred_image_connection_id: form.connection_id || '',
        preferred_video_model: videoForm.model || '',
        preferred_video_connection_id: videoForm.connection_id || '',
      }),
    })
    activeAgentSession.value = sess
    await loadAgentSessions()
    void nextTick(() => scrollAgentToBottom(true))
    void pollAgentSession(sess.id)
  } catch (error: any) {
    showToast('error', error.message)
    sendingAgent.value = false
  }
}

async function pollAgentSession(sessionId: string) {
  try {
    const shouldStick = isNearBottom()
    const sess = await api(`/api/agent/sessions/${sessionId}`)
    if (activeAgentSession.value?.id === sessionId) {
      activeAgentSession.value = sess
      if (shouldStick) void nextTick(() => scrollAgentToBottom(false))
    }
    for (const msg of sess.messages || []) {
      for (const jref of msg.jobs || []) {
        if (jref.id) {
          if (!agentJobsById[jref.id]) void refreshAgentJobCard(jref.id)
          else if (['queued', 'running'].includes(agentJobsById[jref.id].status)) startPollingJob(jref.id)
        }
      }
    }
    if (sess.status === 'running') {
      if (agentPollTimer) clearTimeout(agentPollTimer)
      agentPollTimer = setTimeout(() => void pollAgentSession(sessionId), 160)
      return
    }
    if (sess.status === 'awaiting_approval') {
      sendingAgent.value = false
      agentInspectorOpen.value = true
      await loadAgentSessions()
      if (shouldStick) void nextTick(() => scrollAgentToBottom(true))
      return
    }
    sendingAgent.value = false
    await Promise.all([loadAgentSessions(), loadJobHistory(true), loadBoardAssets()])
    if (shouldStick) void nextTick(() => scrollAgentToBottom(true))
    // Refresh session list again shortly after turn completes to pick up async LLM-summarized title
    setTimeout(() => {
      void loadAgentSessions()
    }, 2600)
  } catch {
    sendingAgent.value = false
  }
}

// Job Polling
function startPollingJob(jobId: string) {
  if (!jobId || pollingJobIds.has(jobId)) return
  pollingJobIds.add(jobId)
  void pollJob(jobId)
}

async function pollJob(jobId: string, pollErrors = 0) {
  try {
    const updated = await api(`/api/jobs/${jobId}`)
    agentJobsById[jobId] = updated
    upsertJobHistory(updated)
    if (job.value?.id === jobId) {
      job.value = updated
      elapsed.value = Math.round((Date.now() - startedAt.value) / 1000)
    }
    if (videoJob.value?.id === jobId) {
      videoJob.value = updated
      videoElapsed.value = Math.round((Date.now() - videoStartedAt.value) / 1000)
    }
    if (['queued', 'running'].includes(updated.status)) {
      setTimeout(() => void pollJob(jobId, 0), updated.media_type === 'video' ? 2500 : 1200)
      return
    }
    pollingJobIds.delete(jobId)
    if (job.value?.id === jobId) submitting.value = false
    if (videoJob.value?.id === jobId) videoSubmitting.value = false
    void Promise.all([loadBoardAssets(), loadStorage(), loadJobHistory(true)])
    if (activeView.value === 'gallery') void resetGallery()
  } catch {
    if (pollErrors < 3) {
      setTimeout(() => void pollJob(jobId, pollErrors + 1), 2000)
      return
    }
    pollingJobIds.delete(jobId)
    submitting.value = false
    videoSubmitting.value = false
  }
}

function dismissBatchFailure(failureKey: string) {
  dismissedFailureKeys.add(failureKey)
  persistDismissedFailures()
  if (job.value && stageBatchImageCount.value === 0 && !['queued', 'running'].includes(job.value.status) && visibleBatchFailures.value.length === 0) {
    job.value = null
  }
}

function dismissAllCurrentJobErrors() {
  for (const f of visibleBatchFailures.value) {
    dismissedFailureKeys.add(f.key)
  }
  persistDismissedFailures()
  if (stageBatchImageCount.value === 0) {
    job.value = null
  }
}

async function retryFailedBatchSlot(failureKey: string) {
  const currentJob = job.value
  if (!currentJob || submitting.value) return
  dismissedFailureKeys.add(failureKey)
  persistDismissedFailures()
  try {
    submitting.value = true
    const qualities = modelQualityOptions(currentJob.model || form.model)
    const created: Job = await api('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        continue_job_id: currentJob.id,
        media_type: 'image',
        connection_id: currentJob.connection_id || form.connection_id,
        model: currentJob.model || form.model,
        prompt: currentJob.prompt || form.prompt,
        size: currentJob.size || form.size,
        aspect_ratio: currentJob.aspect_ratio || form.aspect_ratio || '',
        image_size: currentJob.image_size || form.image_size || '',
        quality: (qualities.length && form.quality !== 'auto') ? form.quality : '',
        count: 1,
        concurrency: 1,
        timeout: requestTimeout.value,
        retries: networkRetries.value,
      }),
    })
    job.value = created
    startedAt.value = Date.now()
    elapsed.value = 0
    upsertJobHistory(created)
    startPollingJob(created.id)
  } catch (error: any) {
    showToast('error', error.message)
    submitting.value = false
  }
}

async function deleteHistoryJobById(jobId: string, silent = false) {
  try {
    await api(`/api/jobs/${jobId}/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    })
    jobHistory.value = jobHistory.value.filter((item) => item.id !== jobId)
    if (job.value?.id === jobId) {
      job.value = null
      submitting.value = false
    }
    if (videoJob.value?.id === jobId) {
      videoJob.value = null
      videoSubmitting.value = false
    }
    if (!silent) showToast('success', '已移除该条创作记录')
  } catch (error: any) {
    if (!silent) showToast('error', error.message)
  }
}

function deleteHistoryJobItem(item: HistoryRecordItem) {
  void deleteHistoryJobById(item.id)
}

async function deleteHistoryJobIds(ids: string[]) {
  if (!ids.length) return
  for (const id of ids) {
    await deleteHistoryJobById(id, true)
  }
  showToast('success', `已清理 ${ids.length} 条创作记录`)
}

function deleteCurrentImageJob() {
  if (job.value?.id) void deleteHistoryJobById(job.value.id)
}

function deleteCurrentVideoJob() {
  if (videoJob.value?.id) void deleteHistoryJobById(videoJob.value.id)
}

function refillFromImageHistory(item: HistoryRecordItem) {
  if (item.prompt) form.prompt = item.prompt
  if (item.model) {
    form.model = item.model
    normalizeModel()
  }
  mobileStudioPane.value = 'controls'
  showToast('info', '已回填该记录的提示词与模型')
}

function refillFromVideoHistory(item: HistoryRecordItem) {
  if (item.prompt) videoForm.prompt = item.prompt
  if (item.model) {
    videoForm.model = item.model
    normalizeVideoModel()
  }
  mobileStudioPane.value = 'controls'
  showToast('info', '已回填该视频记录的提示词与模型')
}

function summaryFromJob(value: Job): JobSummary {
  const mediaType = value.media_type || value.result?.media_type || (value.result?.videos?.length ? 'video' : 'image')
  const firstImg = value.result?.images?.[0]
  const firstVid = value.result?.videos?.[0]
  return {
    id: value.id,
    media_type: mediaType,
    name: deriveSmartJobTitle(value.prompt, value.name, mediaType),
    status: value.status,
    created_at: value.created_at,
    updated_at: value.updated_at || value.completed_at || value.created_at,
    model: value.model,
    prompt: String(value.prompt || '').slice(0, 140),
    count: Number(value.result?.requested ?? value.count) || 1,
    concurrency: Number(value.concurrency) || 1,
    succeeded: Number(value.result?.succeeded ?? value.result?.images?.length ?? 0),
    failed: Number(value.result?.failed ?? value.result?.failures?.length ?? 0),
    thumbnail_url: firstImg?.url || '',
    video_url: firstVid?.url || '',
    error: String(value.error || '').slice(0, 240),
  }
}

function upsertJobHistory(value: Job) {
  const summary = summaryFromJob(value)
  jobHistory.value = [summary, ...jobHistory.value.filter((item) => item.id !== summary.id)].slice(0, 50)
}

async function loadJobHistory(silent = false) {
  try {
    const data = await api('/api/jobs?limit=50')
    jobHistory.value = data.items || []
    for (const item of jobHistory.value) {
      if (['queued', 'running'].includes(item.status)) startPollingJob(item.id)
    }
  } catch (error: any) {
    if (!silent) showToast('error', error.message)
  }
}

async function restoreHistoryJob(item: JobSummary) {
  try {
    const restored = await api(`/api/jobs/${item.id}`)
    job.value = restored
    form.prompt = restored.prompt || ''
    if (restored.connection_id) form.connection_id = restored.connection_id
    form.model = restored.model || form.model
    form.size = restored.size || ''
    form.aspect_ratio = restored.aspect_ratio || ''
    form.image_size = restored.image_size || ''
    form.count = Math.max(1, Number(restored.count) || 1)
    elapsed.value = Number(restored.result?.duration_seconds) || 0
    submitting.value = ['queued', 'running'].includes(restored.status)
    if (submitting.value) startPollingJob(restored.id)
  } catch (error: any) {
    showToast('error', error.message)
  }
}

// Prompts
function preview(item: Prompt) {
  if (broken.has(item.id) || !item.preview) return ''
  return item.preview
}

function onPreviewError(item: Prompt) {
  broken.add(item.id)
}

async function loadLibrary(polling = false) {
  try {
    const wasSyncing = library.syncing
    Object.assign(library, await api('/api/library'))
    if (library.syncing) {
      if (libraryTimer) clearTimeout(libraryTimer)
      libraryTimer = setTimeout(() => void loadLibrary(true), 1400)
    } else if (polling && wasSyncing) {
      await resetPrompts()
    }
  } catch {}
}

async function requestPage(offset: number, version: number) {
  if (version !== requestVersion) return
  loadingPrompts.value = true
  const params = new URLSearchParams({ offset: String(offset), limit: String(PAGE_SIZE) })
  if (filters.keyword.trim()) params.set('keyword', filters.keyword.trim())
  if (filters.source !== 'all') params.set('source', filters.source)
  if (filters.category !== 'all') params.set('category', filters.category)
  try {
    const page = await api(`/api/prompts?${params.toString()}`)
    if (version !== requestVersion) return
    prompts.value = offset === 0 ? page.items : [...prompts.value, ...page.items]
    promptTotal.value = page.total
    categories.value = page.categories || []
    hasMore.value = page.has_more
  } finally {
    if (version === requestVersion) loadingPrompts.value = false
  }
}

async function resetPrompts() {
  const version = ++requestVersion
  prompts.value = []
  hasMore.value = true
  await requestPage(0, version)
}

async function loadNextPage() {
  if (loadingPrompts.value || !hasMore.value) return
  await requestPage(prompts.value.length, requestVersion)
}

async function refreshAll() {
  if (library.syncing) return
  library.syncing = true
  try {
    await api('/api/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    void loadLibrary(true)
  } catch {
    library.syncing = false
  }
}

function applyPromptToImage(item: Prompt) {
  form.prompt = item.prompt
  form.filename = item.title.replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 60) || 'generated'
  mobileStudioPane.value = 'controls'
  void switchView('create')
}

function applyPromptFromViewer() {
  if (!selectedImage.value?.prompt) return
  form.prompt = selectedImage.value.prompt
  mobileStudioPane.value = 'controls'
  closeImageViewer()
  void switchView('create')
}

function openPromptDetail(item: Prompt) {
  const url = preview(item)
  if (!url) {
    applyPromptToImage(item)
    return
  }
  imageViewerSource.value = 'prompt'
  selectedImage.value = { id: item.id, media_type: 'image', name: item.title, bytes: 0, created_at: '', url, prompt: item.prompt, model: item.image_model }
}

// Gallery
async function requestGalleryPage(pageNumber: number, version: number) {
  if (version !== galleryRequestVersion) return
  loadingGallery.value = true
  const limit = Number(galleryPageSize.value)
  const params = new URLSearchParams({
    offset: String((Math.max(1, pageNumber) - 1) * limit),
    limit: String(limit),
    sort: gallerySort.value,
    media_type: galleryMediaType.value,
  })
  if (galleryKeyword.value.trim()) params.set('keyword', galleryKeyword.value.trim())
  try {
    const page = await api(`/api/gallery?${params.toString()}`)
    if (version !== galleryRequestVersion) return
    galleryItems.value = page.items
    galleryPage.value = page.page
    galleryPageCount.value = page.page_count
  } finally {
    if (version === galleryRequestVersion) loadingGallery.value = false
  }
}

async function resetGallery(pageNumber = 1) {
  await requestGalleryPage(pageNumber, ++galleryRequestVersion)
}

async function setGalleryMediaType(kind: 'all' | 'image' | 'video') {
  galleryMediaType.value = kind
  gallerySelectedIds.clear()
  await resetGallery(1)
}

async function goGalleryPage(pageNumber: number) {
  if (pageNumber < 1 || pageNumber > galleryPageCount.value) return
  await resetGallery(pageNumber)
  stageScrollEl.value?.scrollTo({ top: 0, behavior: 'smooth' })
}

function isGallerySelected(id: string) {
  return gallerySelectedIds.has(id)
}

function toggleGalleryItem(id: string) {
  if (gallerySelectedIds.has(id)) gallerySelectedIds.delete(id)
  else gallerySelectedIds.add(id)
}

function toggleGalleryPage() {
  const allSelected = galleryPageSelected.value
  for (const item of galleryItems.value) {
    if (allSelected) gallerySelectedIds.delete(item.id)
    else gallerySelectedIds.add(item.id)
  }
}

async function runGalleryAction(action: 'delete', singleId = '') {
  const ids = singleId ? [singleId] : [...gallerySelectedIds]
  if (!ids.length) return
  if (!await requestConfirmation({ title: `永久删除 ${ids.length} 件作品？`, message: '删除后不可恢复。', confirmLabel: '删除', tone: 'danger' })) return
  try {
    galleryMutationBusy.value = true
    await api('/api/gallery/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, scope: 'ids', ids, exclude_ids: [] }) })
    if (singleId) closeImageViewer()
    gallerySelectedIds.clear()
    await Promise.all([resetGallery(galleryPage.value), loadBoardAssets(), loadStorage()])
  } finally {
    galleryMutationBusy.value = false
  }
}

async function downloadGalleryArchive() {
  if (!gallerySelectedIds.size) return
  try {
    galleryArchiveBusy.value = true
    const blob = await (await getRuntime()).archive({ scope: 'ids', ids: [...gallerySelectedIds], exclude_ids: [] })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `klong-archive-${new Date().toISOString().slice(0, 10)}.zip`
    document.body.appendChild(link)
    link.click()
    setTimeout(() => { link.remove(); URL.revokeObjectURL(url) }, 30_000)
  } finally {
    galleryArchiveBusy.value = false
  }
}

// Updates
async function checkForUpdates(notify = false) {
  if (updateStatus.checking) return
  updateStatus.checking = true
  updateStatus.error = ''
  try {
    const latestVersion = await fetchLatestStudioVersion(updateCheckUrl, rawPkgCheckUrl)
    updateStatus.latestVersion = latestVersion
    updateStatus.checkedAt = Date.now()
    updateStatus.checked = true
    try { window.localStorage.setItem(updateCacheKey, JSON.stringify({ latestVersion, checkedAt: updateStatus.checkedAt })) } catch {}
    if (notify) showToast(updateAvailable.value ? 'info' : 'success', updateAvailable.value ? `发现新版本 ${latestVersion}` : '当前已是最新')
  } catch (error: any) {
    updateStatus.error = error?.message || '检查失败'
    if (notify) showToast('error', updateStatus.error)
  } finally {
    updateStatus.checking = false
  }
}

async function runOneClickUpdate() {
  if (updatingSystem.value) return
  try {
    updatingSystem.value = true
    const res = await api('/api/system/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target_version: updateStatus.latestVersion || '' }) })
    showToast('success', `校验通过 (${res.sha256 || 'OK'})，正在热重启…`)
    for (let i = 0; i < 20; i += 1) {
      await new Promise((r) => window.setTimeout(r, 900))
      try {
        const health = await fetch('/api/health', { cache: 'no-store' })
        if (health.ok) { window.location.reload(); return }
      } catch {}
    }
    window.location.reload()
  } catch (error: any) {
    updatingSystem.value = false
    showToast('error', error.message)
  }
}

// Helpers
async function switchView(view: WorkspaceView) {
  activeView.value = view
  if (view === 'create' || view === 'video') void loadJobHistory(true)
  if (view === 'agent' || view === 'create' || view === 'video') void loadBoardAssets()
  if (view === 'gallery') await resetGallery()
  await nextTick()
  bindObserver()
}

function openGalleryImage(item: GalleryItem) {
  imageViewerSource.value = 'gallery'
  selectedImage.value = item
}

function openGeneratedImage(image: any) {
  if (!image?.url) return
  imageViewerSource.value = 'gallery'
  selectedImage.value = {
    id: image.id || String(image.index || 1),
    media_type: 'image',
    name: image.output?.split(/[\\/]/).pop() || `结果 ${image.index || 1}`,
    bytes: image.bytes || 0,
    created_at: image.created_at || '',
    url: image.url,
    prompt: image.prompt || form.prompt,
    model: image.model || job.value?.model || form.model,
    width: image.width,
    height: image.height,
  }
}

function closeImageViewer() {
  selectedImage.value = null
}

const selectedPromptView = computed(() => renderPromptPreviewHtml(selectedImage.value?.prompt || ''))

function sourceShortName(source: any) {
  return sourceDisplay[source.id] || source.name
}
function clearFilters() {
  filters.keyword = ''
  filters.source = 'all'
  filters.category = 'all'
}
function browseSource(id: string) {
  filters.keyword = ''
  filters.category = 'all'
  filters.source = id
}
function historyItemTitle(item: JobSummary) {
  return deriveSmartJobTitle(item.prompt, item.name, item.media_type || 'image')
}
function statusLabel(value: string) {
  return ({ queued: '排队', running: '生成中', completed: '已完成', failed: '失败' } as Record<string, string>)[value] || value
}
function pixelDimensions(item: GalleryItem) {
  return item.width && item.height ? `${item.width} × ${item.height}` : ''
}
function formatBytes(value: number) {
  if (!value) return '0 B'
  return value >= 1048576 ? `${(value / 1048576).toFixed(2)} MiB` : `${Math.round(value / 1024)} KiB`
}

async function copyPrompt(value = '') {
  if (!value) return
  try { await navigator.clipboard.writeText(value); showToast('success', '已复制') } catch {}
}

function showToast(type: ToastTone, message: string) {
  const id = `${Date.now()}-${++toastSequence}`
  toasts.value.push({ id, type, message })
  setTimeout(() => removeToast(id), 3000)
}
function removeToast(id: string) {
  toasts.value = toasts.value.filter((t) => t.id !== id)
}

function requestConfirmation(options: ConfirmationOptions) {
  if (confirmationResolver) confirmationResolver(false)
  confirmation.value = {
    title: options.title,
    message: options.message,
    confirmLabel: options.confirmLabel || '确认',
    cancelLabel: options.cancelLabel || '取消',
    tone: options.tone || 'neutral',
  }
  return new Promise<boolean>((resolve) => { confirmationResolver = resolve })
}
function resolveConfirmation(confirmed: boolean) {
  const resolve = confirmationResolver
  confirmationResolver = null
  confirmation.value = null
  resolve?.(confirmed)
}

function toggleColorTheme() {
  colorTheme.value = colorTheme.value === 'dark' ? 'light' : 'dark'
  document.documentElement.dataset.theme = colorTheme.value
  document.documentElement.style.colorScheme = colorTheme.value
  try { window.localStorage.setItem(themeStorageKey, colorTheme.value) } catch {}
}

function onPasteImages(event: ClipboardEvent) {
  const files = Array.from(event.clipboardData?.items || [])
    .filter((i) => i.kind === 'file')
    .map((i) => i.getAsFile())
    .filter((f): f is File => Boolean(f))
  if (!files.length) return
  if (activeView.value === 'agent') {
    event.preventDefault()
    void uploadAndAttachAgentFiles(files)
  } else if (activeView.value === 'create') {
    event.preventDefault()
    addInputFiles(files)
  } else if (activeView.value === 'video') {
    const valid = files.map(normalizedInputFile).filter((f): f is File => Boolean(f))
    if (valid.length) {
      event.preventDefault()
      const used = videoLocalFiles.value.length + (videoReferenceAsset.value ? 1 : 0)
      const room = Math.max(0, maxVideoRefImages.value - used)
      for (const f of valid.slice(0, room)) {
        videoLocalFiles.value.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: f.name,
          file: f,
          previewUrl: URL.createObjectURL(f),
        })
      }
    }
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (confirmation.value) resolveConfirmation(false)
  else if (connectionOpen.value) closeConnection()
  else if (selectedImage.value) closeImageViewer()
}

watch(() => filters.keyword, () => {
  if (filterTimer) clearTimeout(filterTimer)
  filterTimer = setTimeout(() => void resetPrompts(), 300)
})
watch(() => filters.source, () => {
  if (filters.category !== 'all') filters.category = 'all'
  void resetPrompts()
})
watch(() => filters.category, () => void resetPrompts())
watch(galleryKeyword, () => {
  if (galleryFilterTimer) clearTimeout(galleryFilterTimer)
  galleryFilterTimer = setTimeout(() => void resetGallery(1), 300)
})
watch(() => form.count, () => normalizeModel())

function bindObserver() {
  observer?.disconnect()
  if (activeView.value === 'prompts' && loadSentinel.value) observer?.observe(loadSentinel.value)
}

onMounted(async () => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('paste', onPasteImages)
  window.addEventListener('resize', onWindowResize, { passive: true })
  await getRuntime()
  await Promise.all([loadSettings(), loadStorage(), loadCatalog()])
  await Promise.all([loadJobHistory(true), loadAgentSessions(), loadBoardAssets()])
  await loadLibrary()
  await resetPrompts()
  await nextTick()
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting) && activeView.value === 'prompts') void loadNextPage()
    },
    { rootMargin: '500px 0px' },
  )
  bindObserver()
  try {
    const cached = JSON.parse(window.localStorage.getItem(updateCacheKey) || '{}')
    if (cached.latestVersion && cached.checkedAt && Date.now() - Number(cached.checkedAt) < updateCacheMaxAge) {
      updateStatus.latestVersion = String(cached.latestVersion)
      updateStatus.checkedAt = Number(cached.checkedAt)
      updateStatus.checked = true
    } else {
      void checkForUpdates(false)
    }
  } catch {
    void checkForUpdates(false)
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('paste', onPasteImages)
  window.removeEventListener('resize', onWindowResize)
  observer?.disconnect()
  if (agentPollTimer) clearTimeout(agentPollTimer)
  clearInputImages()
  clearVideoLocalFile()
  studioRuntime?.dispose()
})
</script>
