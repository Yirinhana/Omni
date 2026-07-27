<template>
  <div class="agent-home">
    <!-- Task Header -->
    <div class="task-header">
      <div class="task-header-info">
        <div class="task-title">{{ taskTitle }}</div>
        <div class="task-subtitle">
          <template v-if="state.seed">
            <span>{{ state.chapters.length }} / {{ state.totalChapters || '?' }} 章</span>
            <span>·</span>
            <span :title="(state.phase === 'error' || state.phase === 'insufficient-balance') ? (state.lastError || '') : ''">{{ phaseText }}</span>
            <span v-if="currentVolume">·</span>
            <span v-if="currentVolume">{{ currentVolume }}</span>
            <span class="progress-inline" v-if="showProgress">
              <span class="mini-progress-bar"><span class="mini-progress-fill" :style="{ width: Math.round(state.progress * 100) + '%' }"></span></span>
              <span class="progress-pct">{{ Math.round(state.progress * 100) }}%</span>
            </span>
            <span v-if="sessionCost > 0" class="cost-chip" :title="costBreakdownText">· 已花 ¥{{ sessionCost.toFixed(2) }}</span>
          </template>
          <template v-else>
            <span>还没开书 · 跟砚秋说一句话就行</span>
          </template>
        </div>
      </div>
      <div class="task-header-actions">
        <button v-if="isRunning" class="btn" @click="auto.pause()">暂停</button>
        <button v-else-if="canResume" class="btn" @click="auto.resume()">继续</button>
        <button class="btn assets-toggle-btn" :class="{ 'is-active': assetsOpen }" :aria-pressed="assetsOpen" @click="assetsOpen = !assetsOpen">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
          资产
        </button>
      </div>
    </div>

    <!-- 发车后过程可视化：跑批时的活动条，证明"她在干活、没卡死" -->
    <div class="pipeline-activity" :class="{ 'pipeline-activity--danger': latestLogDanger }" v-if="auto.isRunning.value">
      <span class="pa-pulse"><span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span></span>
      <span class="pa-phase">{{ phaseText }}</span>
      <span class="pa-detail" v-if="latestLog">{{ latestLog }}</span>
      <span class="pa-spacer"></span>
      <span class="pa-elapsed">已运行 {{ runElapsedLabel }}</span>
      <span class="pa-eta" v-if="etaLabel">· {{ etaLabel }}</span>
    </div>
    <!-- 停在审批闸时：明确告诉用户"在等你"，别和"在干活"混淆 -->
    <div class="pipeline-waiting" v-else-if="isAwaitingReview">
      <svg class="pw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="10" y1="4" x2="10" y2="20"/><line x1="14" y1="4" x2="14" y2="20"/></svg>
      <span>停下了，正等你过目放行——看下面砚秋的消息，点「通过，继续」就接着写；想改直接说。</span>
    </div>
    <div class="pipeline-risk" v-if="unresolvedGrillHigh > 0">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3L2 21h20L12 3z"/><line x1="12" y1="9" x2="12" y2="14"/><circle cx="12" cy="18" r="1" fill="currentColor" stroke="none"/></svg>
      <span>拷问质量门：未闭环高危 {{ unresolvedGrillHigh }} 处。{{ state.approvalMode === 'auto' ? '完全访问已继续，风险会保留到复核闭环。' : '当前停靠，需审阅后再继续。' }}</span>
    </div>

    <!-- G8 期2 写作任务面板：多书任务一览，点按切换（跑批中锁定） -->
    <div class="task-panel" v-if="pipelineTasks.length > 0">
      <button class="task-panel-toggle" @click="taskPanelOpen = !taskPanelOpen">
        写作任务 {{ pipelineTasks.length }} {{ taskPanelOpen ? '▲' : '▼' }}
      </button>
      <div v-if="taskPanelOpen" class="task-list">
        <button
          v-for="t in pipelineTasks"
          :key="t.id"
          class="task-item"
          :class="{ active: t.id === currentBookId(), disabled: auto.isRunning.value && t.id !== currentBookId() }"
          @click="switchTask(t.id)"
        >
          <span class="task-title">《{{ t.title }}》</span>
          <span class="task-meta">{{ t.phase }} · {{ t.chapters }}/{{ t.totalChapters }}章</span>
        </button>
      </div>
    </div>

    <div class="body-row">
      <!-- Center: chat column -->
      <div class="chat-col">
        <div class="chat-area" ref="messagesEl" @scroll="handleScroll">
          <div class="empty-greeting" v-if="chat.messages.value.length === 0">
            <div class="greeting-main">今日著何，公子。</div>
            <div class="greeting-sub">一句话，成一部书。</div>
          </div>
          <template v-else>
          <div class="load-more-hint" v-if="hasMoreMessages">上拉查看更早的对话</div>
          <template v-for="m in visibleMessages" :key="m.id">
            <!-- 工作单状态机卡：仅渲染已终结的（活跃工单钉在输入框上方固定面板，不随聊天滚走） -->
            <PlanStateCard
              v-if="m.role === 'note' && m.plan && m.plan.state !== 'active' && m.id !== chat.pinnedPlan.value?.messageId"
              :plan="m.plan"
            />
            <!-- 工具日志卡：note + tool 字段，现代 agent 日志（进行中/耗时/文件变更） -->
            <ToolLogCard v-else-if="m.role === 'note' && m.tool" :tool="m.tool" @delete="chat.removeMessage(m.id)" />

            <div class="msg" :class="msgClass(m)" :id="'msg-' + m.id" v-else>
              <div class="msg-label" v-if="m.role === 'assistant'">
                <span class="label-dot"></span>
                砚秋
              </div>
              <div class="msg-bubble">
                <button class="msg-delete-btn" title="删除这条" @click="chat.removeMessage(m.id)">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="3" x2="9" y2="9"/><line x1="9" y1="3" x2="3" y2="9"/></svg>
                </button>
                <span class="msg-text" v-if="m.role === 'assistant'" v-html="renderMdLite(m.text)"></span>
                <span class="msg-text" v-else>{{ m.text }}</span>

                <!-- seed 确认卡 -->
                <div class="embed-card" v-if="m.seedDraft">
                  <div class="embed-card-header">种子确认</div>
                  <div class="embed-card-body">
                    <div class="seed-grid">
                      <span class="seed-label">种子句</span><span class="seed-value">{{ m.seedDraft.seedSentence }}</span>
                      <span class="seed-label">题材</span><span class="seed-value highlight">{{ m.seedDraft.genre }}</span>
                      <span class="seed-label">章数</span><span class="seed-value">{{ m.seedDraft.targetChapters }}</span>
                      <span class="seed-label">每章字数</span><span class="seed-value">{{ m.seedDraft.targetWordsPerChapter || 2500 }}</span>
                      <template v-if="m.seedDraft.targetVolumes">
                        <span class="seed-label">卷数</span><span class="seed-value">{{ m.seedDraft.targetVolumes }}</span>
                      </template>
                      <template v-if="m.seedDraft.volumeChapterTargets?.length">
                        <span class="seed-label">逐卷章数</span><span class="seed-value">{{ m.seedDraft.volumeChapterTargets.join(' / ') }}</span>
                      </template>
                      <span class="seed-label">风格档</span><span class="seed-value highlight">{{ m.seedDraft.marketStyle || 'tomato' }}</span>
                    </div>
                    <div class="seed-estimate">{{ seedEstimateText(m.seedDraft) }}</div>
                  </div>
                  <div class="embed-card-footer" v-if="chat.pendingSeed.value">
                    <button class="btn" @click="chat.sendUserMessage('种子还要改一下')">还要改</button>
                    <!-- 她还在说话时禁用：confirmSeed 开头就 `busy 即 return`，
                         按钮却照样可点——点下去静默什么都不发生（v55 实测踩到，
                         日志里连一条"发车"都没有）。这正是本项目打过多次的"死按钮"。 -->
                    <button
                      class="btn btn-primary"
                      :disabled="chat.busy.value"
                      :title="chat.busy.value ? '砚秋正在应答，稍候即可发车' : ''"
                      @click="chat.confirmSeed()"
                    >{{ chat.busy.value ? '稍候…' : '确认发车' }}</button>
                  </div>
                </div>

                <div class="opts" v-if="m.options?.length && m.id === lastAssistantId">
                  <button v-for="o in m.options" :key="o.label" class="btn pill" @click="chat.clickOption(o)">{{ o.label }}</button>
                </div>
              </div>
              <div class="msg-meta" v-if="m.role === 'user'">你</div>
            </div>
          </template>

          <div class="msg msg--agent" v-if="chat.busy.value">
            <div class="busy-message-head">
              <div class="msg-label"><span class="label-dot"></span>砚秋</div>
              <button class="stop-reply-btn" type="button" title="停止本轮回复" @click="chat.cancelActiveResponse()">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1" /></svg>
                停止
              </button>
            </div>
            <div class="msg-bubble">
              <div class="busy-tool-line" v-if="chat.activeToolLabel.value">
                正在{{ chat.activeToolLabel.value }}
                <span class="typing-indicator">
                  <span class="typing-dot"></span>
                  <span class="typing-dot"></span>
                  <span class="typing-dot"></span>
                </span>
              </div>
              <div class="busy-thinking" v-if="chat.reasoningText.value">
                <div class="busy-thinking-label">思考过程</div>
                <div class="busy-thinking-text">{{ thinkingPreview }}</div>
              </div>
              <span class="msg-text" v-if="chat.streamingText.value" v-html="renderMdLite(chat.streamingText.value)"></span>
              <template v-else-if="!chat.activeToolLabel.value && !chat.reasoningText.value">
                思考中
                <span class="typing-indicator">
                  <span class="typing-dot"></span>
                  <span class="typing-dot"></span>
                  <span class="typing-dot"></span>
                </span>
              </template>
            </div>
          </div>
          </template>
        </div>

        <!-- G11·OpenWorker 待批准收件箱：涉及后果的请求集中停靠（不再只是会刷走的气泡） -->
        <div class="approval-inbox" v-if="inboxItems.length">
          <button class="inbox-toggle" @click="inboxOpen = !inboxOpen">
            待批准 {{ inboxItems.length }} 项 {{ inboxOpen ? '▲' : '▼' }}
          </button>
          <div v-if="inboxOpen" class="inbox-list">
            <button
              v-for="item in inboxItems"
              :key="item.id"
              class="inbox-item"
              @click="scrollToMessage(item.id)"
            >{{ item.text }}</button>
          </div>
        </div>

        <!-- 常驻工作单：钉在对话框上方（像 todo list，随勾单实时更新、不随聊天滚走）。
             钉的是最近一张单——办妥/搁下也留着，直到她立新单顶替；已终结的默认折起。 -->
        <div class="pinned-plan" v-if="chat.pinnedPlan.value">
          <button class="pinned-plan-toggle" @click="planCollapsed = !planCollapsed">
            <span class="pinned-plan-caret">{{ planCollapsed ? '▸' : '▾' }}</span>
            <span class="pinned-plan-goal">{{ chat.pinnedPlan.value.plan.goal }}</span>
            <span class="pinned-plan-count">{{ planDoneCount }}/{{ chat.pinnedPlan.value.plan.steps.length }}</span>
          </button>
          <PlanStateCard v-if="!planCollapsed" :plan="chat.pinnedPlan.value.plan" />
        </div>

        <div class="input-area">
          <div class="slash-menu" v-if="slashMenuOpen">
            <div
              class="slash-item"
              v-for="(cmd, i) in filteredSlashCommands"
              :key="cmd.key"
              :class="{ active: i === slashActiveIndex }"
              @mousedown.prevent="applySlashCommand(cmd)"
              @mouseenter="slashActiveIndex = i"
            >
              <span class="slash-item-name">/{{ cmd.key }}</span>
              <span class="slash-item-desc">{{ cmd.desc }}</span>
            </div>
            <div class="slash-item-empty" v-if="!filteredSlashCommands.length">没有匹配的命令</div>
          </div>
          <div class="input-card">
            <textarea
              class="input-textarea"
              v-model="draft"
              rows="1"
              placeholder="跟砚秋说点什么…（Enter 发送，Shift+Enter 换行；输入 / 唤出快捷命令）"
              @input="onDraftInput"
              @keydown="onComposerKeydown"
              @blur="slashMenuOpen = false"
            ></textarea>
            <div class="input-toolbar">
              <button class="new-book-btn" @click="startNewBook">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                新书
              </button>
              <button class="new-book-btn" @click="pickStyleFile" title="上传一篇 txt/md 范文，让史官学这个笔法">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                文风
              </button>
              <input ref="styleFileInput" type="file" accept=".txt,.md,text/plain,text/markdown" style="display:none" @change="onStyleFile" />
              <div class="toolbar-spacer"></div>
              <span
                class="context-usage"
                :class="{ 'context-usage--warn': chat.contextUsage.value.percent >= 80 }"
                :title="`当前会话约占 ${chat.contextUsage.value.tokens.toLocaleString()} tokens / 窗口 ${chat.contextUsage.value.limit.toLocaleString()}（估算，含系统提示词与工具表固定开销）`"
              >⛁ {{ (chat.contextUsage.value.tokens / 1000).toFixed(1) }}k / {{ (chat.contextUsage.value.limit / 1000).toFixed(0) }}k ({{ chat.contextUsage.value.percent }}%)</span>
              <button class="approval-pill" :class="{ auto: approvalMode === 'auto', discuss: approvalMode === 'discuss' }" @click="toggleApproval" :title="approvalMode === 'auto' ? '完全访问（全自动）：点击切只读讨论' : approvalMode === 'discuss' ? '只读讨论：她只聊不动手，点击切回逐步审批' : '逐步审批：大方向停靠等你过目，点击切完全访问'">
                <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                {{ approvalMode === 'auto' ? '完全访问' : approvalMode === 'discuss' ? '只读讨论' : '逐步审批' }}
              </button>
              <div class="model-picker">
                <button class="model-tag" @click.stop="modelMenuOpen = !modelMenuOpen">{{ conciergeModel }}
                  <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg>
                </button>
                <div class="model-menu" v-if="modelMenuOpen">
                  <div
                    class="model-item"
                    v-for="opt in MODEL_OPTIONS"
                    :key="opt.provider + opt.model"
                    :class="{ active: opt.model === conciergeModel }"
                    @click="pickModel(opt)"
                  >
                    <span class="model-item-name">{{ opt.model }}</span>
                    <span class="model-item-provider">{{ opt.label }}</span>
                  </div>
                  <router-link class="model-item model-item-more" to="/config" @click="modelMenuOpen = false">更多设置…</router-link>
                </div>
              </div>
              <!-- busy 不禁用：砚秋工具链跑着时公子可随时插话（sendUserMessage 会打断当前链条接新指令） -->
              <button class="send-btn-round" :disabled="!draft.trim()" @click="send" aria-label="发送">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- File preview panel (split view) -->
      <div class="preview-col" v-if="previewTitle">
        <div class="preview-head">
          <strong>{{ previewTitle }}</strong>
          <span class="preview-actions">
            <button class="btn" v-if="previewEditable && !previewEditing" @click="beginPreviewEdit">编辑</button>
            <button class="btn" v-if="canRestorePreview && !previewEditing" @click="restorePreviewChapter">恢复上一版</button>
            <button class="btn btn-primary" v-if="previewEditing" @click="savePreviewEdit">保存</button>
            <button class="btn" v-if="previewEditing" @click="previewEditing = false">取消</button>
            <button class="btn" @click="closePreview">关闭</button>
          </span>
        </div>
        <textarea class="preview-editor" v-if="previewEditing" v-model="previewDraft"></textarea>
        <pre class="preview-body" v-else>{{ previewText }}</pre>
      </div>

      <div class="assets-resize-handle" v-if="assetsOpen" @pointerdown="assetsResize.onDown"></div>
      <!-- Right: assets panel -->
      <aside class="assets-panel" :class="{ open: assetsOpen }">
        <div class="assets-header">{{ isArchivedBookActive ? '藏本资产（只读）' : '作品资产' }}</div>

        <!-- 近期变更：最近 5 条带文件改动的工具操作，新→旧 -->
        <div class="recent-changes" v-if="recentToolChanges.length">
          <div class="asset-section-title">近期变更</div>
          <div class="recent-change-item" v-for="m in recentToolChanges" :key="m.id">
            <span class="recent-change-name">{{ m.tool!.name }}</span>
            <span class="recent-change-files">
              <span
                class="file-chip"
                :class="{ clickable: isViewable(f) }"
                v-for="f in m.tool!.files"
                :key="f"
                @click="isViewable(f) && openFile(f)"
              >{{ fileLabel(f) }}</span>
            </span>
          </div>
          <div class="asset-divider"></div>
        </div>

        <!-- 归档书：读快照资产，旧归档没有 assets 字段就提示一句 -->
        <div class="assets-scroll" v-if="isArchivedBookActive">
          <template v-if="archivedAssetsLoading">
            <div class="asset-empty-hint">加载中…</div>
          </template>
          <template v-else-if="!archivedAssetsSupported">
            <div class="asset-empty-hint">该书归档于旧版本，无资产快照</div>
          </template>
          <template v-else>
            <div class="asset-item" v-if="archivedAssets.bible" @click="openArchivedBible">
              <svg class="asset-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>
              <span class="asset-name">设定圣经</span>
            </div>
            <div class="asset-item" v-if="archivedAssets.canon" @click="openArchivedCanon">
              <svg class="asset-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
              <span class="asset-name">故事圣经</span>
            </div>
            <div class="asset-item" v-if="archivedAssets.worldState" @click="openArchivedWorldState">
              <svg class="asset-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/></svg>
              <span class="asset-name">世界状态</span>
            </div>

            <div class="asset-divider" v-if="archivedChapters.length"></div>
            <template v-if="archivedChapters.length">
              <div class="asset-section-title">章节（{{ archivedChapters.length }}）</div>
              <div class="asset-item" v-for="c in archivedChapters" :key="c.index" @click="openArchivedChapter(c.index)">
                <span class="asset-name">第 {{ c.index + 1 }} 章 {{ c.title }}</span>
              </div>
            </template>
          </template>
        </div>

        <!-- 当前书：行为不变 -->
        <div class="assets-scroll" v-else>
          <div class="asset-item" @click="openBible">
            <svg class="asset-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>
            <span class="asset-name">设定圣经</span>
          </div>
          <div class="asset-item" v-if="state.canon" @click="openCanon">
            <svg class="asset-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
            <span class="asset-name">故事圣经</span>
            <span class="asset-badge badge-count">{{ state.canon.cards.length }} 卡</span>
          </div>
          <div class="asset-item" v-if="state.worldState" @click="openWorldState">
            <svg class="asset-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/></svg>
            <span class="asset-name">世界状态</span>
            <span class="asset-badge badge-info">已更新</span>
          </div>
          <div class="asset-item" v-if="state.canon" @click="openRoster">
            <svg class="asset-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg>
            <span class="asset-name">人物</span>
            <span class="asset-badge badge-count">{{ state.canon.cards.length }} 人</span>
          </div>
          <div class="asset-item" @click="openMeta">
            <svg class="asset-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
            <span class="asset-name">简介</span>
          </div>

          <div class="asset-divider" v-if="state.volumes.length"></div>

          <template v-if="state.volumes.length">
            <div class="volume-section-header" :class="{ collapsed: volumesCollapsed }" @click="volumesCollapsed = !volumesCollapsed">
              <svg class="collapse-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
              卷纲（{{ state.volumes.length }} 卷）
            </div>
            <div v-show="!volumesCollapsed">
              <div class="volume-item" v-for="(v, i) in state.volumes" :key="v.number" @click="openVolume(i)">
                <svg v-if="v.chapters?.length && i < state.currentVolumeIndex" class="asset-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                <span v-else-if="i === state.currentVolumeIndex" class="asset-dot"></span>
                <span v-else class="badge-muted" style="font-size:11px;">--</span>
                <span class="vol-name">第 {{ v.number }} 卷 {{ v.title }}</span>
                <span class="vol-chapters" v-if="v.chapters?.length">{{ v.chapters.length }} 章</span>
                <span class="badge-muted" v-else>未展开</span>
              </div>
            </div>
          </template>

          <div class="asset-divider" v-if="state.chapters.length"></div>

          <template v-if="state.chapters.length">
            <div class="asset-section-title">最近章节</div>
            <div
              class="asset-item"
              :class="{ highlight: c.index === recentChapters[recentChapters.length - 1]?.index }"
              v-for="c in recentChapters"
              :key="c.index"
              @click="openChapter(c.index)"
            >
              <span class="asset-name">第 {{ c.index + 1 }} 章 {{ c.title }}</span>
            </div>
            <div class="view-all-link" v-if="state.chapters.length > 5" @click="$router.push('/reader')">查看全部 {{ state.chapters.length }} 章 &rarr;</div>
          </template>

          <div class="asset-divider" v-if="libraryBooks.length"></div>
          <template v-if="libraryBooks.length">
            <div class="asset-section-title">藏本</div>
            <div class="asset-item" v-for="b in libraryBooks" :key="b.id || b.title" @click="$router.push('/reader')">
              <span class="asset-name">{{ b.title || '未命名' }}</span>
            </div>
          </template>
        </div>

        <div class="assets-footer" v-if="!isArchivedBookActive && state.chapters.length">
          <span class="footer-stat">{{ totalWordsDisplay }}</span>
          <span class="footer-stat cost">¥{{ state.costEstimate.toFixed(2) }}</span>
        </div>
      </aside>
      <div class="assets-overlay" :class="{ open: assetsOpen }" @click="assetsOpen = false"></div>
    </div>

    <ChapterDrawModal
      :open="!!chat.drawResult.value"
      :chapter-index="chat.drawResult.value?.chapterIndex ?? 0"
      :candidates="chat.drawResult.value?.candidates ?? []"
      @close="chat.discardDraw()"
      @pick="chat.applyDrawnChapter($event)"
    />
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'AgentHome' })
import { ref, computed, onMounted, onUnmounted, onActivated, watch, nextTick } from 'vue'
import { useAutoNovel } from '@/composables/useAutoNovel'
import { useAgentChat } from '@/composables/useAgentChat'
import { useFactoryConfigStore } from '@/stores/factoryConfig'
import { useProjectStore } from '@/stores/project'
import { estimateBook, formatEstimate } from '@/utils/costEstimate'
import { readSharedFile, writeSharedFile } from '@/api/ipc'
import { renderMdLite } from '@/utils/mdLite'
import { formatStudioBibleForPrompt } from '@/utils/novelStudioArchitecture'
import { formatCardsForPrompt, formatStatusForPrompt, type StoryCanon, type StoryStatus } from '@/utils/storyCanon'
import { canonToRosterText } from '@/utils/canonRoster'
import { formatWorldStateForPrompt } from '@/prompts/agents/longform'
import ChapterDrawModal from '@/components/ChapterDrawModal.vue'
import ToolLogCard from '@/components/agent/ToolLogCard.vue'
import PlanStateCard from '@/components/agent/PlanStateCard.vue'
import { usePanelWidth, restorePanelWidth } from '@/composables/usePanelWidth'

// 资产预览文本化：直接给公子看可读文本，不看 JSON（复用喂 prompt 的现成格式化）
function bibleToText(bible: unknown): string {
  if (!bible) return '（还没有设定圣经）'
  const text = formatStudioBibleForPrompt(bible as any)
  return text?.trim() ? text : '（设定圣经为空）'
}
function canonToText(canon: unknown, status?: unknown): string {
  if (!canon) return '（还没有故事圣经）'
  const c = canon as StoryCanon
  const parts: string[] = []
  if (c.protagonist) parts.push(`主角：${c.protagonist}`)
  if ((c as any).endingDirection) parts.push(`结局走向：${(c as any).endingDirection}`)
  const mysteries = (c as any).mysteries
  if (Array.isArray(mysteries) && mysteries.length) {
    parts.push(`核心谜底：\n${mysteries.map((m: any) => `- ${m.question} → ${m.answer}`).join('\n')}`)
  }
  parts.push(formatCardsForPrompt(c))
  if (status && typeof status === 'object' && Object.keys(status).length) {
    parts.push(formatStatusForPrompt(status as StoryStatus))
  }
  return parts.filter(Boolean).join('\n\n')
}
function worldStateToText(ws: unknown): string {
  if (!ws) return '（还没有世界状态）'
  const text = formatWorldStateForPrompt(ws)
  return text?.trim() ? text : '（世界状态为空）'
}

const auto = useAutoNovel()
const chat = useAgentChat()

// G8 期2 写作任务面板（每 15s 刷新一次，切书后立刷）
const pipelineTasks = ref<Array<{ id: string; title: string; phase: string; chapters: number; totalChapters: number }>>([])
const taskPanelOpen = ref(true)

async function refreshPipelineTasks() {
  try {
    pipelineTasks.value = await auto.listPipelineTasks()
  } catch { pipelineTasks.value = [] }
}
async function switchTask(id: string) {
  if (auto.isRunning.value) return
  const r = await auto.switchPipelineBook(id)
  if (!r.ok) { alert(r.message); return }
  await refreshPipelineTasks()
}
setInterval(refreshPipelineTasks, 15_000)
void refreshPipelineTasks()

// G11 待批准收件箱：会过期的请求集中停靠（聊天气泡会刷走，收件箱不会）
const inboxOpen = ref(true)
const inboxItems = computed(() => {
  const items: Array<{ id: string; text: string }> = []
  if (chat.pendingSeed.value) items.push({ id: 'pending-seed', text: '新书种子待确认发车' })
  const msgs = chat.messages.value
  for (let i = msgs.length - 1; i >= 0 && items.length < 8; i--) {
    const m = msgs[i]
    if ((m.role === 'assistant' || m.role === 'note') && m.options?.length) {
      const first = (m.text || '').replace(/\s+/g, ' ').slice(0, 40)
      items.push({ id: m.id, text: `${first}（${m.options.length} 个选项）` })
    }
  }
  return items
})
function scrollToMessage(id: string) {
  if (id === 'pending-seed') {
    const el = document.querySelector('.embed-card-footer, [class*=seed]')
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    return
  }
  const el = document.getElementById('msg-' + id)
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}
const factoryConfig = useFactoryConfigStore()
const projectStore = useProjectStore()
const state = auto.state

/** 本次累计已花费（元），供顶栏成本片。 */
const sessionCost = computed(() => projectStore.apiUsage.estimatedCost)

/** 成本片 tooltip：分模型消耗明细（定价表命中的模型才单列，其余并入全局单价） */
const costBreakdownText = computed(() => {
  const byModel = projectStore.apiUsage.byModel || {}
  const lines = Object.entries(byModel).map(([m, u]) =>
    `${m}：¥${u.cost.toFixed(3)}（${u.promptTokens + u.completionTokens} tok）`)
  return lines.length ? `本次累计 API 花费\n${lines.join('\n')}` : '本次累计 API 花费'
})

/** busy 气泡里的思考过程预览：推理流可能很长，只取末尾一屏。 */
const thinkingPreview = computed(() => {
  const r = chat.reasoningText.value || ''
  return r.length > 600 ? '…' + r.slice(-600) : r
})

/** seed 确认卡的成本/时长预估（按当前模型单价）。 */
function seedEstimateText(seed: { targetChapters?: number; targetWordsPerChapter?: number }): string {
  const u = projectStore.apiUsage
  return formatEstimate(estimateBook({
    targetChapters: seed.targetChapters || 0,
    targetWordsPerChapter: seed.targetWordsPerChapter || 2500,
    promptPrice: u.promptPrice,
    completionPrice: u.completionPrice
  }))
}
const isRunning = auto.isRunning
const canResume = auto.canResume
const conciergeModel = computed(() => factoryConfig.config.roles.concierge.model)

// 权限模式三态：逐步审批（大方向停靠）→ 完全访问（全自动）→ 只读讨论（她只聊不动手）
const approvalMode = computed(() => state.value.approvalMode || 'step')
async function toggleApproval() {
  const next = approvalMode.value === 'step' ? 'auto' : approvalMode.value === 'auto' ? 'discuss' : 'step'
  localStorage.setItem('novgen.ui.approvalMode', next)
  await auto.setApprovalMode(next)
}

// 砚秋模型快捷切换：key 都在凭据管理器里，选完即生效，不用去设色页填任何东西
const MODEL_OPTIONS = [
  { provider: 'minimax' as const, model: 'MiniMax-M3', label: 'MiniMax' },
  { provider: 'minimax' as const, model: 'MiniMax-M2.7', label: 'MiniMax' },
  { provider: 'deepseek' as const, model: 'deepseek-v4-flash', label: 'DeepSeek' }
]
const modelMenuOpen = ref(false)
async function pickModel(opt: { provider: 'minimax' | 'deepseek'; model: string }) {
  modelMenuOpen.value = false
  const cfg = factoryConfig.config.roles.concierge
  cfg.provider = opt.provider
  cfg.model = opt.model
  try { await factoryConfig.saveConfig() } catch (e) { console.error('[AgentStudio] save model failed', e) }
}
function closeModelMenu() { modelMenuOpen.value = false }

function startNewBook() {
  void chat.sendUserMessage('我想开一本新书')
}

const draft = ref('')
const previewTitle = ref('')
const previewText = ref('')
const libraryBooks = chat.libraryCache
const messagesEl = ref<HTMLElement | null>(null)
const assetsOpen = ref(true)
const volumesCollapsed = ref(false)

const ASSETS_MIN = 200
const ASSETS_MAX = 420
const ASSETS_DEFAULT = 260
const assetsResize = usePanelWidth({
  cssVar: '--assets-width',
  storageKey: 'novgen.ui.assetsWidth',
  min: ASSETS_MIN,
  max: ASSETS_MAX,
  defaultWidth: ASSETS_DEFAULT,
  edge: 'left'
})

/** 近期变更：从消息里过滤带 tool.files 的已完成 note，最近 5 条，新→旧。 */
const recentToolChanges = computed(() => {
  const list = chat.messages.value.filter(m => m.role === 'note' && m.tool?.files?.length && m.tool.status !== 'running')
  return list.slice(-5).reverse()
})

/** 工作区文件名 → 中文显示名（呈现给用户的只有中文，不露原始文件名）。 */
const FILE_LABELS: Record<string, string> = {
  'authored_setting.md': '设定圣经',
  'studio_bible.json': '设定圣经',
  'story_canon.json': '故事圣经',
  'story_status.json': '角色状态',
  'world_state.json': '世界状态',
  'auto_novel_state.json': '写作进度',
  'publishing_state.json': '成稿',
  'agent_skills.json': '庐中技能',
  'agent_memory.json': '东家档案',
  'library_index.json': '藏本书库',
  'factory_config.json': '模型配置',
}
function fileLabel(f: string): string {
  if (FILE_LABELS[f]) return FILE_LABELS[f]
  if (/^library_book_/.test(f)) return '藏本快照'
  return f.replace(/\.(json|md)$/i, '')
}
/** 有可读预览视图的文件，点击后在中栏打开。 */
const VIEWABLE_FILES = new Set(['authored_setting.md', 'studio_bible.json', 'story_canon.json', 'story_status.json', 'world_state.json'])
function isViewable(f: string): boolean { return VIEWABLE_FILES.has(f) }
function openFile(f: string): void {
  if (f === 'authored_setting.md' || f === 'studio_bible.json') { void openBible(); return }
  if (f === 'story_canon.json' || f === 'story_status.json') { openCanon(); return }
  if (f === 'world_state.json') { openWorldState() }
}

const MESSAGE_WINDOW = 20
const visibleCount = ref(MESSAGE_WINDOW)
const visibleMessages = computed(() => chat.messages.value.slice(-visibleCount.value))
const hasMoreMessages = computed(() => chat.messages.value.length > visibleCount.value)

const PHASE_TEXT: Record<string, string> = {
  idle: '空闲', 'building-arena': '方向竞技场', 'awaiting-arena-choice': '待选主方向',
  'building-tuning': '追问定调', 'building-world': '构建世界', 'building-canon': '定稿圣经',
  'awaiting-canon-review': '圣经待检阅', 'planning-outline': '规划卷纲',
  'expanding-volume': '展开章纲', 'writing-chapters': '逐章写作',
  'awaiting-volume-review': '本卷待检阅', completed: '已完本',
  'awaiting-bible-review': '圣经待检阅', 'awaiting-outline-review': '大纲待检阅',
  'awaiting-chapter-review': '本章待放行', 'awaiting-agent-step': '砚秋审阅中',
  error: '出错', 'insufficient-balance': '余额不足', paused: '已暂停'
}
const phaseText = computed(() => PHASE_TEXT[state.value.phase] || state.value.phase)
const showProgress = computed(() => state.value.phase !== 'idle' && state.value.phase !== 'completed')
// awaiting-agent-step 是等砚秋审阅（她驾驶），不是等公子放行，不算在内
const isAwaitingReview = computed(() => state.value.phase.startsWith('awaiting') && state.value.phase !== 'awaiting-agent-step')

// 发车后过程可视化：最新活动日志 + 每秒跳动的计时器（证明没卡死）+ ETA
const latestLog = computed(() => {
  const lines = state.value.lastLogLines
  return lines?.length ? lines[lines.length - 1] : ''
})
const latestLogDanger = computed(() => latestLog.value.includes('【高危】') || latestLog.value.includes('未闭环高危'))
const unresolvedGrillHigh = computed(() => Object.values(state.value.grillReports || {})
  .reduce((total, report) => total + (report?.unresolvedHigh || 0), 0))
const runElapsed = ref(0)
let runTimer: ReturnType<typeof setInterval> | null = null
watch(() => auto.isRunning.value, (running) => {
  if (runTimer) { clearInterval(runTimer); runTimer = null }
  if (running) { runElapsed.value = 0; runTimer = setInterval(() => { runElapsed.value++ }, 1000) }
}, { immediate: true })
onUnmounted(() => { if (runTimer) clearInterval(runTimer) })
const runElapsedLabel = computed(() => {
  const s = runElapsed.value
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})
const etaLabel = computed(() => {
  const e = auto.etaSeconds.value
  if (!e || e <= 0) return ''
  const m = Math.round(e / 60)
  return m >= 1 ? `约剩 ${m} 分钟` : '快好了'
})
const recentChapters = computed(() => state.value.chapters.slice(-5))
const taskTitle = computed(() => state.value.outline?.title || state.value.seed?.title || '砚秋 · 主理人')
const currentVolume = computed(() => {
  const v = state.value.volumes[state.value.currentVolumeIndex]
  return v ? `第${state.value.currentVolumeIndex + 1}卷` : ''
})
const totalWordsDisplay = computed(() => {
  const totalChars = state.value.chapters.reduce((sum, c) => sum + (c.wordCount || 0), 0)
  return totalChars >= 10000 ? `${(totalChars / 10000).toFixed(1)} 万字` : `${totalChars} 字`
})

function msgClass(m: { role: string }) {
  if (m.role === 'user') return 'msg--user'
  if (m.role === 'note') return 'msg--system'
  return 'msg--agent'
}

const lastAssistantId = computed(() => {
  const list = chat.messages.value
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].role === 'assistant') return list[i].id
  }
  return ''
})

function send() {
  const t = draft.value.trim()
  if (!t) return
  draft.value = ''
  slashMenuOpen.value = false
  void chat.sendUserMessage(t)
}

// 文风上传：浏览器读文件内容（无需绝对路径、无新依赖），交砚秋归纳
const styleFileInput = ref<HTMLInputElement | null>(null)
function pickStyleFile() { styleFileInput.value?.click() }
async function onStyleFile(e: Event) {
  const input = e.target as HTMLInputElement
  const f = input.files?.[0]
  input.value = ''
  if (!f) return
  try { await chat.importStyleFromText(await f.text()) }
  catch (err) { console.error('[AgentStudio] 读取文风文件失败', err) }
}

// ─── 斜杠命令面板 ───────────────────────────────────────
interface SlashCommand {
  key: string
  desc: string
  /** fill：把 text 放进输入框光标处不发送；send：直接发送 text */
  mode: 'fill' | 'send'
  text: string
}
const SLASH_COMMANDS: SlashCommand[] = [
  { key: '新书', desc: '开始聊一本新书的种子', mode: 'send', text: '我想开一本新书' },
  { key: '抽卡', desc: '给某一章重新抽三稿任选', mode: 'fill', text: '把第 章重新抽三稿' },
  { key: '归档', desc: '把当前书归档进藏本', mode: 'fill', text: '把这本书归档' },
  { key: '导出', desc: '把当前书导出成 txt', mode: 'fill', text: '把这本书导出成 txt' },
  { key: '进度', desc: '查看现在写到哪了', mode: 'send', text: '现在写到哪了？' },
  { key: '技能', desc: '给砚秋记一条长期规矩', mode: 'fill', text: '记一条庐规：' },
  { key: '记忆', desc: '看看砚秋记得哪些偏好', mode: 'send', text: '你都记得我哪些偏好？' },
  { key: '帮助', desc: '介绍砚秋都能做什么', mode: 'send', text: '介绍一下你都能做什么' }
]
const slashMenuOpen = ref(false)
// 常驻工作单的折叠态：办妥/搁下的单默认折起——它该一直在，但不该一直占半屏
const planCollapsedManual = ref<boolean | null>(null)
const planCollapsed = computed({
  get: () => planCollapsedManual.value ?? (chat.pinnedPlan.value?.plan.state !== 'active'),
  set: (v: boolean) => { planCollapsedManual.value = v }
})
const planDoneCount = computed(() =>
  (chat.pinnedPlan.value?.plan.steps || []).filter(s => s.status === 'done').length)
// 换了一张单就回到默认折叠策略（新单展开、旧单折起）
watch(() => chat.pinnedPlan.value?.messageId, () => { planCollapsedManual.value = null })
const slashActiveIndex = ref(0)
const filteredSlashCommands = computed(() => {
  const q = draft.value.slice(1).trim()
  if (!q) return SLASH_COMMANDS
  return SLASH_COMMANDS.filter(c => c.key.includes(q))
})

function onDraftInput() {
  slashMenuOpen.value = draft.value.startsWith('/')
  slashActiveIndex.value = 0
}

function applySlashCommand(cmd: SlashCommand) {
  slashMenuOpen.value = false
  if (cmd.mode === 'send') {
    draft.value = ''
    void chat.sendUserMessage(cmd.text)
  } else {
    draft.value = cmd.text
  }
}

function onComposerKeydown(e: KeyboardEvent) {
  if (slashMenuOpen.value && filteredSlashCommands.value.length) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      slashActiveIndex.value = (slashActiveIndex.value + 1) % filteredSlashCommands.value.length
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      slashActiveIndex.value = (slashActiveIndex.value - 1 + filteredSlashCommands.value.length) % filteredSlashCommands.value.length
      return
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      applySlashCommand(filteredSlashCommands.value[slashActiveIndex.value])
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      slashMenuOpen.value = false
      return
    }
  }
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    send()
  }
}

async function openBible() {
  previewTitle.value = '设定圣经'
  try {
    // authored 优先：用户定稿的世界观散文，可读显示、可改（存回 authored_setting.md）
    if (!isArchivedBookActive.value) {
      const authored = await readSharedFile('authored_setting.md')
      if (authored && authored.trim()) {
        previewKind.value = 'authored'
        previewText.value = authored
        return
      }
    }
    previewKind.value = isArchivedBookActive.value ? 'readonly' : 'bible'
    const raw = await readSharedFile('studio_bible.json')
    if (!raw || !raw.trim() || raw.trim() === '{}') { previewText.value = '（还没有设定圣经）'; return }
    previewText.value = bibleToText(JSON.parse(raw))
  } catch { previewText.value = '（读取失败）' }
}
function openCanon() {
  previewKind.value = isArchivedBookActive.value ? 'readonly' : 'canon'
  previewTitle.value = '故事圣经'
  previewText.value = canonToText(state.value.canon, state.value.canonStatus)
}
function openWorldState() {
  previewKind.value = 'readonly'
  previewTitle.value = '世界状态'
  previewText.value = worldStateToText(state.value.worldState)
}
function openVolume(i: number) {
  previewKind.value = 'readonly'
  const v = state.value.volumes[i]
  previewTitle.value = `第 ${v.number} 卷《${v.title}》卷纲`
  previewText.value = [
    `开篇：${v.opening}`, `中转：${v.midpoint}`, `高潮：${v.climax}`, `卷末钩子：${v.hook_to_next}`,
    `关键角色：${v.key_characters.join('、')}`, `核心冲突：${v.key_conflicts.join('、')}`,
    v.chapters?.length ? `\n已展开 ${v.chapters.length} 章：\n${v.chapters.map(c => `${c.number}. ${c.title}`).join('\n')}` : '\n（章纲未展开）'
  ].join('\n')
}
function metaToText(meta: any): string {
  return [
    meta.blurb ? `【简介】\n${meta.blurb}` : '',
    Array.isArray(meta.titles) && meta.titles.length ? `\n【书名候选】\n${meta.titles.map((t: string, i: number) => `${i + 1}. ${t}`).join('\n')}` : '',
    Array.isArray(meta.tags) && meta.tags.length ? `\n【标签】\n${meta.tags.join('、')}` : ''
  ].filter(Boolean).join('\n')
}
function openRoster() {
  previewKind.value = 'readonly'
  previewTitle.value = '人物'
  previewText.value = canonToRosterText(state.value.canon as StoryCanon | null)
}
async function openMeta() {
  previewTitle.value = '简介'
  try {
    const raw = await readSharedFile('book_meta.json')
    if (!raw || !raw.trim() || raw.trim() === '{}') {
      previewKind.value = 'readonly'
      previewText.value = '（还没有简介——跟砚秋说"写个简介"，或完本时她会主动提议）'
      return
    }
    previewKind.value = isArchivedBookActive.value ? 'readonly' : 'meta'
    previewText.value = metaToText(JSON.parse(raw))
  } catch { previewKind.value = 'readonly'; previewText.value = '（读取失败）' }
}
function openChapter(index: number) {
  const c = state.value.chapters.find(x => x.index === index)
  if (!c) return
  previewKind.value = 'chapter'
  previewChapterIndex.value = index
  previewTitle.value = `第 ${index + 1} 章《${c.title}》（${c.wordCount} 字）`
  previewText.value = c.content || '（本章生成失败，无正文）'
}

function closePreview() {
  previewTitle.value = ''
  previewText.value = ''
  previewEditing.value = false
  previewKind.value = 'readonly'
}

// ── 分栏手动编辑：章节改正文，圣经/canon 改原始 JSON（校验后落盘）────────
const previewKind = ref<'readonly' | 'chapter' | 'bible' | 'canon' | 'authored' | 'meta'>('readonly')
const previewChapterIndex = ref(-1)
const previewEditing = ref(false)
const previewDraft = ref('')

/** 当前预览章是否有上一版可恢复。 */
const canRestorePreview = computed(() => {
  if (previewKind.value !== 'chapter' || previewChapterIndex.value < 0 || isArchivedBookActive.value) return false
  const ch = state.value.chapters.find(c => c.index === previewChapterIndex.value)
  return !!(ch?.previousContent && ch.previousContent.trim())
})
async function restorePreviewChapter() {
  const idx = previewChapterIndex.value
  if (await auto.undoChapter(idx)) openChapter(idx)
}
const previewEditable = computed(() => previewKind.value !== 'readonly')

async function beginPreviewEdit() {
  if (previewKind.value === 'chapter') {
    const c = state.value.chapters.find(x => x.index === previewChapterIndex.value)
    previewDraft.value = c?.content || ''
  } else if (previewKind.value === 'bible') {
    try { previewDraft.value = await readSharedFile('studio_bible.json') } catch { previewDraft.value = '{}' }
  } else if (previewKind.value === 'canon') {
    previewDraft.value = JSON.stringify(state.value.canon, null, 2)
  } else if (previewKind.value === 'authored') {
    previewDraft.value = previewText.value
  } else if (previewKind.value === 'meta') {
    try { previewDraft.value = JSON.parse(await readSharedFile('book_meta.json')).blurb || '' } catch { previewDraft.value = '' }
  }
  previewEditing.value = true
}

async function savePreviewEdit() {
  try {
    if (previewKind.value === 'chapter') {
      await auto.updateChapterContent(previewChapterIndex.value, previewDraft.value)
      previewText.value = previewDraft.value
      previewTitle.value = previewTitle.value.replace(/（\d+ 字）/, `（${previewDraft.value.length} 字）`)
    } else if (previewKind.value === 'bible') {
      const parsed = JSON.parse(previewDraft.value)
      await writeSharedFile('studio_bible.json', JSON.stringify(parsed, null, 2))
      previewText.value = bibleToText(parsed)
    } else if (previewKind.value === 'canon') {
      const parsed = JSON.parse(previewDraft.value)
      if (!Array.isArray(parsed?.cards)) throw new Error('canon 缺少 cards 数组')
      await auto.saveCanonEdits(parsed)
      previewText.value = canonToText(parsed, state.value.canonStatus)
    } else if (previewKind.value === 'authored') {
      await writeSharedFile('authored_setting.md', previewDraft.value)
      previewText.value = previewDraft.value
    } else if (previewKind.value === 'meta') {
      let meta: any = {}
      try { meta = JSON.parse(await readSharedFile('book_meta.json')) } catch { /* 空 meta 从头写 */ }
      meta.blurb = previewDraft.value
      meta.updatedAt = new Date().toISOString()
      await writeSharedFile('book_meta.json', JSON.stringify(meta, null, 2))
      previewText.value = metaToText(meta)
    }
    previewEditing.value = false
  } catch (e: any) {
    alert('保存失败：' + (e?.message || e))
  }
}

// 归档书资产浏览：activeChat 的 bookId 若是藏本（非当前书），资产面板改读 library_<id>.json 快照
function currentBookId(): string | null {
  const startedAt = state.value.startedAt
  if (!startedAt) return null
  return 'book_' + startedAt.replace(/[:.\-TZ]/g, '').slice(0, 14)
}

const activeChatBookId = computed(() => {
  const entry = chat.chatIndex.value.find(c => c.id === chat.activeChatId.value)
  return entry?.bookId ?? null
})
const isArchivedBookActive = computed(() => activeChatBookId.value !== null && activeChatBookId.value !== currentBookId())

const archivedAssetsLoading = ref(false)
const archivedAssetsSupported = ref(false)
const archivedAssets = ref<{ bible: any; canon: any; worldState: any }>({ bible: null, canon: null, worldState: null })
const archivedChapters = ref<Array<{ index: number; title: string; content: string }>>([])
const archivedBookTitle = ref('')

async function loadArchivedBookAssets(bookId: string) {
  archivedAssetsLoading.value = true
  archivedAssetsSupported.value = false
  archivedAssets.value = { bible: null, canon: null, worldState: null }
  archivedChapters.value = []
  try {
    let index: Array<{ id?: string; file?: string; title?: string }> = []
    try { index = JSON.parse(await readSharedFile('library_index.json')) } catch { /* 无索引 */ }
    const entry = Array.isArray(index) ? index.find(e => e?.id === bookId) : undefined
    if (!entry?.file) return
    const raw = JSON.parse(await readSharedFile(entry.file))
    archivedBookTitle.value = raw?.outlineDataSnapshot?.title || entry.title || '未命名'
    if (Array.isArray(raw?.chapters)) {
      archivedChapters.value = raw.chapters.map((c: any, i: number) => ({
        index: typeof c.index === 'number' ? c.index : i,
        title: c.title || `第${i + 1}章`,
        content: c.content || ''
      }))
    }
    if (raw?.assets && typeof raw.assets === 'object') {
      archivedAssetsSupported.value = true
      archivedAssets.value = {
        bible: raw.assets.bible ?? null,
        canon: raw.assets.canon ?? null,
        worldState: raw.assets.worldState ?? null
      }
    }
  } catch (e) {
    console.error('[AgentStudio] load archived book assets failed', e)
  } finally {
    archivedAssetsLoading.value = false
  }
}

watch(activeChatBookId, (id) => {
  if (id && isArchivedBookActive.value) void loadArchivedBookAssets(id)
}, { immediate: true })

// 新书起跑（startedAt 变化）时清掉资产预览：旧书的内容不许挂在新书页面上（用户实测投诉）
watch(() => state.value.startedAt, () => {
  previewTitle.value = ''
  previewText.value = ''
  previewChapterIndex.value = -1
})

function openArchivedBible() {
  previewTitle.value = '设定圣经'
  previewText.value = bibleToText(archivedAssets.value.bible)
}
function openArchivedCanon() {
  previewTitle.value = '故事圣经'
  previewText.value = canonToText(archivedAssets.value.canon)
}
function openArchivedWorldState() {
  previewTitle.value = '世界状态'
  previewText.value = worldStateToText(archivedAssets.value.worldState)
}
function openArchivedChapter(index: number) {
  const c = archivedChapters.value.find(x => x.index === index)
  if (!c) return
  previewTitle.value = `第 ${index + 1} 章《${c.title}》`
  previewText.value = c.content || '（本章无正文）'
}

function scrollToBottom() {
  messagesEl.value?.scrollTo({ top: messagesEl.value.scrollHeight })
}

watch(() => chat.messages.value.length, async () => {
  await nextTick()
  scrollToBottom()
})

watch(() => chat.streamingText.value, async () => {
  await nextTick()
  scrollToBottom()
})

let loadingMore = false
async function handleScroll() {
  const el = messagesEl.value
  if (!el || loadingMore) return
  if (el.scrollTop < 40 && hasMoreMessages.value) {
    loadingMore = true
    const prevScrollHeight = el.scrollHeight
    const prevScrollTop = el.scrollTop
    visibleCount.value += MESSAGE_WINDOW
    await nextTick()
    el.scrollTop = el.scrollHeight - prevScrollHeight + prevScrollTop
    loadingMore = false
  }
}

// "新建项目"：不挂靠任何书（null）——新项目 = 开新书，砚秋引导发车后，
// confirmSeed 会把这个会话改绑到新书 id，项目节点自然以新书出现
function handleNewBookEvent() {
  void chat.newConversation(null)
}

onMounted(async () => {
  window.addEventListener('click', closeModelMenu)
  if (!factoryConfig.loaded) { try { await factoryConfig.loadConfig() } catch { /* 用默认 */ } }
  await auto.loadPersistedState()
  await chat.loadChatState()
  await chat.refreshLibraryCache()
  window.addEventListener('novgen:new-book', handleNewBookEvent)
  restorePanelWidth({ cssVar: '--assets-width', storageKey: 'novgen.ui.assetsWidth', min: ASSETS_MIN, max: ASSETS_MAX, defaultWidth: ASSETS_DEFAULT })
  await nextTick()
  scrollToBottom()
})

onActivated(async () => {
  await nextTick()
  scrollToBottom()
})

onUnmounted(() => {
  window.removeEventListener('novgen:new-book', handleNewBookEvent)
  window.removeEventListener('click', closeModelMenu)
})
</script>

<style scoped>
.agent-home {
  height: 100%;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: var(--bg);
}

/* Task Header */
.task-header {
  display: flex;
  align-items: center;
  padding: 14px 24px;
  border-bottom: 1px solid var(--border);
  background: var(--bg);
  gap: 16px;
  flex-shrink: 0;
}
.task-header-info { flex: 1; min-width: 0; }
.task-title {
  font-family: var(--font-serif);
  font-size: 18px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--text);
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.task-subtitle {
  font-size: 12px;
  letter-spacing: 0.02em;
  color: var(--text-muted);
  margin-top: 3px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.progress-inline { display: inline-flex; align-items: center; gap: 6px; }
.mini-progress-bar {
  width: 96px;
  height: 5px;
  background: var(--bg-tertiary);
  box-shadow: inset 0 0 0 1px var(--border);
  border-radius: var(--radius-full);
  overflow: hidden;
}
/* 朱砂渐变进度：从印章红过渡到朱砂，像一笔晕开的印泥 */
.mini-progress-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--accent), var(--accent-hover));
  border-radius: var(--radius-full);
  transition: width 0.3s;
}
.progress-pct { font-family: var(--font-mono); font-size: 11px; letter-spacing: 0.02em; }
.cost-chip { font-family: var(--font-mono); font-size: 11px; color: var(--text-muted); letter-spacing: 0.02em; }
/* G8 期2 写作任务面板 */
.task-panel { border-top: 1px solid var(--border); padding: 4px 16px; }
.task-panel-toggle {
  width: 100%; text-align: left; font-size: 11px; color: var(--text-muted);
  background: none; border: none; cursor: pointer; padding: 2px 0;
}
.task-list { display: flex; flex-direction: column; gap: 4px; padding: 4px 0 8px; max-height: 180px; overflow-y: auto; }
.task-item {
  display: flex; justify-content: space-between; align-items: center; gap: 8px;
  font-size: 12px; padding: 5px 10px; border: 1px solid var(--border);
  border-radius: 8px; background: transparent; cursor: pointer; color: var(--text);
}
.task-item:hover { border-color: var(--accent); }
.task-item.active { border-color: var(--success); }
.task-item.disabled { opacity: 0.5; cursor: not-allowed; }
.task-meta { font-size: 11px; color: var(--text-muted); white-space: nowrap; }

.pipeline-activity {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 24px; font-size: 12px;
  background: var(--bg-secondary);
  border-bottom: 1px solid var(--border);
  color: var(--text-secondary);
}
.pipeline-activity--danger { border-bottom-color: var(--danger); }
.pipeline-activity--danger .pa-detail { color: var(--danger); font-weight: 600; }
.pa-pulse { display: inline-flex; gap: 3px; align-items: center; flex-shrink: 0; }
/* 活动条脉冲点用朱砂，和对话区里的墨色打字点区分开 */
.pa-pulse .typing-dot { background: var(--accent); }
.pa-phase { color: var(--accent); font-weight: 600; white-space: nowrap; letter-spacing: 0.06em; flex-shrink: 0; }
.pa-detail { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-muted); }
.pa-spacer { flex: 1; }
.pa-elapsed { font-family: var(--font-mono); font-size: 11px; letter-spacing: 0.02em; white-space: nowrap; flex-shrink: 0; }
.pa-eta { font-size: 11px; white-space: nowrap; color: var(--text-muted); flex-shrink: 0; }
.pipeline-waiting {
  display: flex; align-items: center; gap: 8px;
  padding: 7px 20px; font-size: 12px;
  background: color-mix(in srgb, var(--warning) 12%, transparent);
  border-bottom: 1px solid var(--warning);
  color: var(--warning);
}
.pipeline-waiting .pw-icon { width: 14px; height: 14px; flex-shrink: 0; }
.pipeline-risk {
  display: flex; align-items: center; gap: 8px;
  padding: 7px 20px; font-size: 12px;
  background: color-mix(in srgb, var(--danger) 10%, transparent);
  border-bottom: 1px solid var(--danger);
  color: var(--danger);
}
.pipeline-risk svg { width: 14px; height: 14px; flex-shrink: 0; }
/* 右侧留出无边框窗口控制钮（固定在窗口右上角）的通道，避免挤在一角 */
.task-header-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; padding-right: 132px; }
.assets-toggle-btn.is-active { background: var(--accent-subtle); border-color: var(--accent); color: var(--accent); }

.btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  font-size: 13px;
  font-family: var(--font-sans);
  font-weight: 500;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: var(--bg-secondary);
  color: var(--text-secondary);
  cursor: pointer;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
  white-space: nowrap;
  user-select: none;
}
.btn:hover { background: var(--accent-subtle); border-color: var(--border-strong); color: var(--text); }
.btn:disabled { opacity: 0.4; cursor: default; }
.btn-primary { background: var(--accent); color: var(--chat-user-text); border-color: var(--accent); }
.btn-primary:hover { background: var(--accent-hover); border-color: var(--accent-hover); }
.btn.pill {
  border-radius: var(--radius-full);
  font-size: 12px;
  padding: 5px 14px;
  background: transparent;
  border: 1px solid var(--accent);
  color: var(--accent);
}
.btn.pill:hover { background: var(--accent-subtle); border-color: var(--accent); color: var(--accent); }
.btn svg { width: 14px; height: 14px; }

/* Body row */
.body-row {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: hidden;
}

/* Chat column */
.chat-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.load-more-hint {
  text-align: center;
  font-size: 12px;
  color: var(--text-muted);
  padding: 4px 0 8px;
  user-select: none;
}

.chat-area {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 24px 24px 36px;
  display: flex;
  flex-direction: column;
  gap: 22px;
}
/* 细墨条滚动条：平时界格色，hover 显墨 */
.chat-area::-webkit-scrollbar { width: 5px; }
.chat-area::-webkit-scrollbar-track { background: transparent; }
.chat-area::-webkit-scrollbar-thumb { background: var(--border-strong); border-radius: var(--radius-full); }
.chat-area::-webkit-scrollbar-thumb:hover { background: var(--ink-muted); }

.msg {
  display: flex;
  flex-direction: column;
  min-width: 0;
  width: fit-content;
  /* 网文阅读行长收敛在 42em 左右，不再满铺 */
  max-width: min(42em, 100%);
  box-sizing: border-box;
  animation: msg-appear 0.2s cubic-bezier(0.22, 0.61, 0.36, 1) both;
}
/* 消息入场：小幅上浮 + 淡入，200ms 内收住 */
@keyframes msg-appear {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}
.msg--user { align-self: flex-end; }
.msg--agent { align-self: flex-start; }
.msg--system { align-self: flex-start; }

.msg-bubble {
  position: relative;
  padding: 12px 18px;
  font-size: 14px;
  line-height: 1.75;
  word-break: break-word;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

/* 单条消息删除：hover 才现身的小叉，单条删除是轻操作，不弹确认 */
.msg-delete-btn {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  opacity: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius);
  transition: opacity 0.15s, background 0.15s, color 0.15s;
}
.msg-delete-btn svg { width: 12px; height: 12px; }
.msg-bubble:hover .msg-delete-btn { opacity: 0.6; }
.msg-delete-btn:hover { opacity: 1 !important; background: var(--accent-subtle); color: var(--danger); }
/* 用户气泡：朱砂渐变 + 大圆角小尾巴，现代聊天气泡 */
.msg--user .msg-bubble {
  background: linear-gradient(150deg, var(--accent-hover), var(--accent) 60%);
  color: var(--chat-user-text);
  border-radius: 16px 16px 4px 16px;
  box-shadow: var(--shadow-md);
}
/* 砚秋的信笺：宣纸底 + 界格 + 左侧 2px 朱砂栏，serif 正文行高放宽到 1.9 */
.msg--agent .msg-bubble {
  background: var(--paper);
  color: var(--text);
  border: 1px solid var(--border);
  border-left: 2px solid var(--accent);
  border-radius: 3px var(--radius-lg) var(--radius-lg) 3px;
  box-shadow: var(--shadow-sm);
  padding: 14px 20px 14px 18px;
  font-family: var(--font-serif);
  line-height: 1.9;
}
.msg--system .msg-bubble {
  background: var(--bg-secondary);
  color: var(--text-secondary);
  border-left: 3px solid var(--accent);
  border-radius: 0 var(--radius-lg) var(--radius-lg) 0;
  font-size: 13px;
  font-style: italic;
  font-family: var(--font-serif);
}
.msg-meta { font-size: 11px; color: var(--text-muted); margin-top: 4px; padding: 0 4px; text-align: right; }
.msg-label {
  font-family: var(--font-serif);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.1em;
  color: var(--text-muted);
  margin-bottom: 5px;
  padding-left: 4px;
  display: flex;
  align-items: center;
  gap: 5px;
}
.msg-label .label-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--accent); }
.busy-message-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.stop-reply-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  color: var(--text-muted);
  font-size: 11px;
  cursor: pointer;
  padding: 2px 4px;
}
.stop-reply-btn:hover { color: var(--danger); }
.stop-reply-btn svg { width: 10px; height: 10px; }

.embed-card {
  margin-top: 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  overflow: hidden;
  background: var(--bg);
}
.embed-card-header {
  padding: 10px 14px;
  font-family: var(--font-serif);
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  border-bottom: 1px solid var(--border);
  background: var(--bg-secondary);
}
.embed-card-body { padding: 14px; }
.seed-grid { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; font-size: 13px; }
.seed-grid .seed-label { color: var(--text-muted); font-weight: 500; white-space: nowrap; }
.seed-grid .seed-value { color: var(--text); }
.seed-grid .seed-value.highlight { color: var(--accent); font-weight: 600; }
.seed-estimate { margin-top: 10px; padding-top: 8px; border-top: 1px dashed var(--border); font-size: 12px; color: var(--text-muted); }
.embed-card-footer {
  padding: 10px 14px;
  border-top: 1px solid var(--border);
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  background: var(--bg-secondary);
}

.opts { display: flex; flex-direction: column; align-items: stretch; gap: 6px; margin-top: 10px; }
.opts .btn.pill {
  width: 100%;
  text-align: left;
  white-space: normal;
  border-radius: var(--radius);
  padding: 8px 12px;
  line-height: 1.4;
}

/* mdLite 渲染内容：气泡内标题降级，别比界面标题还大 */
.msg-text :deep(h4),
.msg-text :deep(h5),
.msg-text :deep(h6) {
  font-family: var(--font-serif);
  font-weight: 600;
  color: var(--text);
  margin: 10px 0 4px;
  line-height: 1.4;
}
.msg-text :deep(h4) { font-size: 15px; }
.msg-text :deep(h5) { font-size: 14px; }
.msg-text :deep(h6) { font-size: 13px; }
.msg-text :deep(p) { margin: 0 0 8px; }
.msg-text :deep(p:last-child) { margin-bottom: 0; }
.msg-text :deep(strong) { font-weight: 700; color: var(--text); }
.msg-text :deep(em) { font-style: italic; }
.msg-text :deep(ul),
.msg-text :deep(ol) { margin: 4px 0 8px; padding-left: 20px; }
.msg-text :deep(li) { margin: 2px 0; }
.msg-text :deep(code) {
  font-family: var(--font-mono);
  font-size: 0.9em;
  background: var(--bg-tertiary);
  border-radius: var(--radius);
  padding: 1px 5px;
}
.msg-text :deep(pre) {
  background: var(--bg-tertiary);
  border-radius: var(--radius);
  padding: 10px 12px;
  margin: 6px 0;
  overflow-x: auto;
}
.msg-text :deep(pre) code {
  background: transparent;
  padding: 0;
  font-size: 12px;
  line-height: 1.5;
  white-space: pre;
}
.msg-text :deep(hr) {
  border: none;
  border-top: 1px solid var(--border);
  margin: 10px 0;
}
.msg-text :deep(table) {
  border-collapse: collapse;
  margin: 6px 0 10px;
  font-size: 13px;
  width: 100%;
  display: block;
  overflow-x: auto;
}
.msg-text :deep(th),
.msg-text :deep(td) {
  border: 1px solid var(--border);
  padding: 5px 10px;
  text-align: left;
  vertical-align: top;
}
.msg-text :deep(thead th) {
  background: var(--bg-secondary);
  font-weight: 600;
  color: var(--text);
}
.msg-text :deep(tbody tr:nth-child(even)) {
  background: var(--accent-subtle);
}

/* 工具日志条：紧凑一行，不是气泡 */
.file-chip {
  font-size: 11px;
  padding: 1px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-tertiary);
  color: var(--text-muted);
  white-space: nowrap;
}
.file-chip.clickable {
  cursor: pointer;
  border-color: var(--accent);
  color: var(--accent);
}
.file-chip.clickable:hover { background: var(--accent-subtle); }

/* busy 气泡里的"正在××"行 */
.busy-tool-line {
  font-size: 12px;
  color: var(--accent);
  margin-bottom: 4px;
  font-family: var(--font-serif);
}

/* busy 气泡里的思考过程：墨色小字、细界格、可滚动一屏 */
.busy-thinking {
  margin: 2px 0 8px;
  padding: 6px 10px;
  border-left: 1px solid var(--border-strong);
  font-size: 12px;
  color: var(--ink-muted);
}
.busy-thinking-label {
  font-family: var(--font-serif);
  font-size: 11px;
  letter-spacing: 0.1em;
  color: var(--ink-muted);
  margin-bottom: 3px;
}
.busy-thinking-text {
  white-space: pre-wrap;
  word-break: break-all;
  line-height: 1.7;
  max-height: 140px;
  overflow-y: auto;
}

/* 空对话居中问候 */
.empty-greeting {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  user-select: none;
}
.greeting-main {
  font-family: var(--font-serif);
  font-size: 28px;
  color: var(--text);
  letter-spacing: 0.15em;
}
.greeting-sub {
  font-size: 13px;
  color: var(--text-muted);
  margin-top: 12px;
}

.typing-indicator { display: inline-flex; align-items: center; gap: 4px; margin-left: 4px; }
.typing-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--text-muted);
  animation: ink-drop 1.4s ease-in-out infinite;
}
.typing-dot:nth-child(2) { animation-delay: 0.2s; }
.typing-dot:nth-child(3) { animation-delay: 0.4s; }
@keyframes ink-drop {
  0% { opacity: 0.3; transform: translateY(-2px) scale(0.8); }
  40% { opacity: 1; transform: translateY(1px) scale(1.1); }
  100% { opacity: 0.3; transform: translateY(2px) scale(0.8); }
}

/* Preview panel (asset detail view, split alongside chat) */
.preview-col {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-left: 1px solid var(--border);
}
.preview-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 16px;
  border-bottom: 1px solid var(--border);
  color: var(--text);
  flex-shrink: 0;
}
.preview-editor {
  flex: 1; margin: 0; padding: 12px 16px;
  border: none; outline: none; resize: none;
  background: var(--bg); color: var(--text);
  font-family: var(--font-serif); font-size: 13px; line-height: 1.9;
}
.preview-actions { display: inline-flex; gap: 6px; }
.preview-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin: 0;
  padding: 16px 24px;
  font-family: var(--font-serif);
  font-size: 13px;
  line-height: 1.8;
  color: var(--text);
  white-space: pre-wrap;
}

/* G11 待批准收件箱 */
.approval-inbox { border-top: 1px solid var(--border); padding: 4px 16px; }
.inbox-toggle {
  width: 100%; text-align: left; font-size: 11px; color: var(--warning);
  background: none; border: none; cursor: pointer; padding: 2px 0;
}
.inbox-list { display: flex; flex-direction: column; gap: 4px; padding: 4px 0 8px; max-height: 160px; overflow-y: auto; }
.inbox-item {
  text-align: left; font-size: 12px; padding: 5px 10px; border: 1px solid var(--border);
  border-radius: 8px; background: transparent; cursor: pointer; color: var(--text);
}
.inbox-item:hover { border-color: var(--accent); }

/* Input area — floating capsule card */
/* 活跃工作单固定面板：钉在输入框上方，顶部墨线与聊天分隔，限高可滚 */
.pinned-plan {
  flex-shrink: 0;
  padding: 8px 24px;
  border-top: 1px solid var(--border);
  background: transparent;
  max-height: 38%;
  overflow-y: auto;
}
.pinned-plan::-webkit-scrollbar { width: 5px; }
.pinned-plan::-webkit-scrollbar-track { background: transparent; }
.pinned-plan::-webkit-scrollbar-thumb { background: var(--border-strong); border-radius: var(--radius-full); }
/* 折叠条：常驻单办妥后折起，只留目标与进度 */
.pinned-plan-toggle {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 4px 2px; margin: 0 0 4px;
  background: transparent; border: none; cursor: pointer;
  color: var(--ink-soft); font-family: var(--font-sans); font-size: 12px; text-align: left;
}
.pinned-plan-toggle:hover { color: var(--ink); }
.pinned-plan-caret { flex-shrink: 0; opacity: 0.7; }
.pinned-plan-goal { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pinned-plan-count { flex-shrink: 0; font-family: var(--font-mono); opacity: 0.75; }
/* 固定面板里的工作单卡：去气泡左边距、占满宽、不做 hover 位移。
   卡头（工作单/目标/进度）由上面的折叠条承担，展开时不重复印一遍。 */
.pinned-plan :deep(.plan-card) { margin: 0; max-width: 100%; }
.pinned-plan :deep(.plan-head) { display: none; }
.pinned-plan :deep(.plan-card):hover { transform: none; box-shadow: var(--shadow-sm); }

.input-area {
  flex-shrink: 0;
  padding: 0 24px 16px;
  background: transparent;
  position: relative;
}

/* 斜杠命令面板：浮在输入卡上方 */
.slash-menu {
  position: absolute;
  left: 24px;
  right: 24px;
  bottom: 100%;
  margin-bottom: 6px;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  overflow: hidden;
  max-height: 260px;
  overflow-y: auto;
  z-index: 20;
}
.slash-item {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 8px 14px;
  cursor: pointer;
  font-family: var(--font-sans);
}
.slash-item:hover,
.slash-item.active { background: var(--bg-tertiary); }
.slash-item-name { color: var(--accent); font-size: 13px; font-weight: 500; flex-shrink: 0; }
.slash-item-desc { color: var(--text-muted); font-size: 12px; }
.slash-item-empty { padding: 10px 14px; color: var(--text-muted); font-size: 12px; font-family: var(--font-sans); }

/* 书案：细界格围边，聚焦时整卡微微浮起、界格转朱砂并晕开一层淡印泥 */
.input-card {
  border-radius: 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-sm);
  padding: 12px 14px 10px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, transform 0.15s ease;
}
.input-card:hover { border-color: var(--border-strong); }
.input-card:focus-within {
  border-color: var(--accent);
  transform: translateY(-1px);
  box-shadow: var(--shadow-lg), 0 0 0 3px var(--accent-subtle);
}
.input-card:hover:focus-within { border-color: var(--accent); }
.input-textarea {
  width: 100%;
  resize: none;
  border: none;
  padding: 2px 2px 8px;
  font-size: 14px;
  font-family: var(--font-sans);
  color: var(--text);
  background: transparent;
  line-height: 1.6;
  min-height: 24px;
  max-height: 160px;
  outline: none;
  display: block;
}
.input-textarea::placeholder { color: var(--text-muted); }

.input-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
}
.toolbar-spacer { flex: 1; }

.context-usage {
  font-size: 10px;
  color: var(--text-muted);
  font-family: var(--font-mono, monospace);
  white-space: nowrap;
  opacity: 0.85;
}
.context-usage--warn { color: var(--warning); opacity: 1; }
.new-book-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  font-size: 12px;
  font-family: var(--font-sans);
  font-weight: 500;
  border-radius: var(--radius-full);
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
  white-space: nowrap;
}
.new-book-btn:hover { background: var(--accent-subtle); border-color: var(--accent); color: var(--accent); }
.new-book-btn svg { width: 12px; height: 12px; }
.model-tag {
  font-size: 11px;
  font-family: var(--font-mono);
  color: var(--text-muted);
  text-decoration: none;
  padding: 4px 6px;
  border-radius: var(--radius);
  transition: background 0.15s ease, color 0.15s ease;
  white-space: nowrap;
}
.model-tag:hover { background: var(--accent-subtle); color: var(--text); }
.approval-pill {
  display: inline-flex; align-items: center; gap: 4px;
  font-size: 11px; padding: 4px 10px; margin-right: 6px;
  border: 1px solid var(--border-strong); border-radius: var(--radius-full);
  background: transparent; color: var(--text-secondary); cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease; white-space: nowrap;
}
.approval-pill:hover { border-color: var(--accent); color: var(--text); }
.approval-pill.auto { border-color: var(--warning); color: var(--warning); background: color-mix(in srgb, var(--warning) 10%, transparent); }
.approval-pill.discuss { border-color: var(--success); color: var(--success); background: color-mix(in srgb, var(--success) 10%, transparent); }
/* 模型标签描边化：胶囊界格，hover 描边转朱砂 */
.model-tag {
  border: 1px solid var(--border);
  border-radius: var(--radius-full);
  padding: 4px 10px;
  background: transparent;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}
.model-tag:hover { border-color: var(--accent); }
.model-picker { position: relative; }
.model-menu {
  position: absolute;
  bottom: calc(100% + 6px);
  right: 0;
  min-width: 190px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  padding: 4px;
  z-index: 40;
}
.model-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 10px;
  border-radius: var(--radius);
  font-size: 12px;
  color: var(--text);
  cursor: pointer;
  text-decoration: none;
}
.model-item:hover { background: var(--accent-subtle); }
.model-item.active .model-item-name { color: var(--accent); font-weight: 600; }
.model-item-name { font-family: var(--font-mono); }
.model-item-provider { font-size: 10px; color: var(--text-muted); }
.model-item-more { justify-content: center; color: var(--text-muted); border-top: 1px solid var(--border); border-radius: 0; margin-top: 2px; }
.send-btn-round {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-full);
  border: none;
  background: var(--accent);
  color: var(--chat-user-text);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease;
  flex-shrink: 0;
  box-shadow: var(--shadow-sm);
}
.send-btn-round:hover:not(:disabled) {
  background: var(--accent-hover);
  transform: scale(1.06);
  box-shadow: var(--shadow-md);
}
.send-btn-round:active:not(:disabled) { transform: scale(0.96); }
.send-btn-round:disabled { opacity: 0.4; cursor: default; }
.send-btn-round svg { width: 15px; height: 15px; }

.assets-resize-handle {
  width: 4px;
  min-width: 4px;
  cursor: col-resize;
  background: transparent;
  transition: background 0.15s;
  z-index: 11;
}
.assets-resize-handle:hover,
.assets-resize-handle:active {
  background: var(--accent);
}
@media (max-width: 1023px) {
  .assets-resize-handle { display: none; }
}

/* Assets panel — real open/close toggle at every width (not just narrow viewports) */
.assets-panel {
  width: var(--assets-width);
  min-width: var(--assets-width);
  background: var(--bg-secondary);
  border-left: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  z-index: 10;
  overflow: hidden;
  transition: width 0.25s ease, min-width 0.25s ease, border-color 0.25s ease;
}
.assets-panel:not(.open) {
  width: 0;
  min-width: 0;
  border-left-color: transparent;
}
.assets-header {
  padding: 16px 16px 12px;
  font-family: var(--font-serif);
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}
.assets-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 8px 0; }
.assets-scroll::-webkit-scrollbar { width: 4px; }
.assets-scroll::-webkit-scrollbar-track { background: transparent; }
.assets-scroll::-webkit-scrollbar-thumb { background: var(--border-strong); border-radius: var(--radius-full); }
.assets-scroll::-webkit-scrollbar-thumb:hover { background: var(--ink-muted); }

.asset-section-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted);
  letter-spacing: 0.12em;
  padding: 12px 16px 6px;
  user-select: none;
}
.recent-changes { padding-top: 4px; }
.recent-change-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 16px;
  font-size: 12px;
}
.recent-change-name { color: var(--text-secondary); }
.recent-change-files { display: flex; flex-wrap: wrap; gap: 4px; }
.asset-empty-hint {
  padding: 16px;
  font-size: 12px;
  color: var(--text-muted);
  font-style: italic;
  line-height: 1.6;
}
.asset-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 16px;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
  font-size: 13px;
  color: var(--text-secondary);
  user-select: none;
}
.asset-item:hover { background: var(--accent-subtle); color: var(--text); }
.asset-item.highlight {
  border-left: 3px solid var(--accent);
  padding-left: 13px;
  color: var(--text);
  font-weight: 500;
}
.asset-item .asset-icon { width: 16px; height: 16px; flex-shrink: 0; opacity: 0.6; }
.asset-item .asset-name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.asset-item .asset-badge { font-size: 11px; padding: 1px 6px; border-radius: var(--radius-full); white-space: nowrap; flex-shrink: 0; }
.badge-success { background: color-mix(in srgb, var(--success) 14%, transparent); color: var(--success); }
.badge-count { background: var(--bg-tertiary); color: var(--text-muted); }
.badge-info { background: var(--accent-subtle); color: var(--accent); }
.badge-muted { color: var(--text-muted); font-size: 11px; }
.asset-check { width: 14px; height: 14px; color: var(--success); flex-shrink: 0; }
.asset-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  flex-shrink: 0;
  animation: pulse-dot 2s ease-in-out infinite;
}
@keyframes pulse-dot {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.5; transform: scale(0.7); }
}
.asset-divider { height: 1px; background: var(--border); margin: 6px 12px; }

.volume-section-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px 4px;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted);
  cursor: pointer;
  user-select: none;
}
.volume-section-header .collapse-icon { width: 12px; height: 12px; transition: transform 0.2s; }
.volume-section-header.collapsed .collapse-icon { transform: rotate(-90deg); }
.volume-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 16px 6px 28px;
  font-size: 12px;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.volume-item:hover { background: var(--accent-subtle); color: var(--text); }
.volume-item .vol-name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.volume-item .vol-chapters { color: var(--text-muted); font-family: var(--font-mono); font-size: 11px; flex-shrink: 0; }

.view-all-link { display: block; padding: 8px 16px; font-size: 12px; color: var(--text-muted); cursor: pointer; transition: color 0.15s ease; }
.view-all-link:hover { color: var(--accent); }

.assets-footer {
  padding: 10px 16px;
  border-top: 1px solid var(--border);
  font-size: 12px;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}
.assets-footer .footer-stat { font-family: var(--font-mono); color: var(--text-secondary); font-weight: 500; }
.assets-footer .footer-stat.cost { color: var(--accent); }

.assets-overlay { display: none; }

@media (max-width: 1023px) {
  .assets-panel,
  .assets-panel:not(.open) {
    position: fixed;
    right: 0;
    top: 0;
    bottom: 0;
    width: var(--assets-width);
    min-width: var(--assets-width);
    border-left-color: var(--border);
    transform: translateX(100%);
    box-shadow: var(--shadow-lg);
    z-index: 20;
  }
  .assets-panel.open { transform: translateX(0); }
  .assets-overlay {
    display: none;
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.3);
    z-index: 19;
  }
  .assets-overlay.open { display: block; }
}

@media (max-width: 767px) {
  .task-header { padding-left: 24px; }
  .chat-area { padding: 16px; }
  .pinned-plan { padding: 8px 16px; }
  .input-area { padding: 10px 16px 14px; }
  .msg { max-width: 100%; }
}
</style>
