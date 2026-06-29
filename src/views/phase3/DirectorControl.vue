<template>
  <div class="production-factory" ref="containerRef">
    <div class="factory-header">
      <h2>🎬 演绎工厂</h2>
      <p class="subtitle">总导演调度 · 场景事件演绎</p>
    </div>

    <div class="factory-layout">
      <!-- 角色面板 -->
      <div class="characters-panel" :style="{ width: sizes[0] + '%' }">
        <div class="panel-header">
          <h3>👥 出场角色</h3>
          <span class="agent-status">🎬 总导演</span>
        </div>
        <div class="character-list">
          <div
            v-for="char in characters"
            :key="char.id"
            class="character-item"
            :class="{ speaking: char.status === 'speaking' }"
            @click="toggleCharExpand(char.id)"
          >
            <div class="char-avatar">{{ char.avatar }}</div>
            <div class="char-info">
              <span class="char-name">{{ char.name }}</span>
              <span class="char-role">{{ char.role }}</span>
            </div>
            <span class="char-expand-icon">{{ expandedCharId === char.id ? '▼' : '▶' }}</span>
          </div>
          <!-- 角色详情展开(在角色卡下方) -->
          <div v-if="expandedCharId && characters.find(c => c.id === expandedCharId)" class="char-detail-panel">
            <div class="char-detail-name">{{ characters.find(c => c.id === expandedCharId)?.name }}</div>
            <div class="char-detail-profile">{{ characters.find(c => c.id === expandedCharId)?.profile }}</div>
          </div>
        </div>
        <div class="empty-hint" v-if="characters.length === 0">
          {{ hasOutline ? '等待总导演创建角色...' : '暂无剧本,请先在剧本工厂生成大纲' }}
        </div>
        <div class="panel-actions" v-if="hasOutline" style="padding: 12px; border-top: 1px solid var(--border);">
          <!-- 有可恢复状态时显示进度提示 -->
          <div v-if="hasResumableState && !isRunning" class="resume-hint">
            📍 检测到未完成的演绎进度(场景 {{ currentSceneIndex + 1 }}/{{ totalScenes }})
          </div>
          <!-- 主控制按钮行 -->
          <div class="btn-row" style="display:flex; gap:6px; flex-wrap:wrap;">
            <button
              v-if="hasResumableState && !isRunning"
              class="btn-start-production"
              @click="startProduction"
              style="flex:1; padding: 8px 10px; background: var(--accent); color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 13px;"
            >📍 继续演绎</button>
            <button
              v-if="!hasResumableState && !isRunning"
              class="btn-start-production"
              @click="startProduction"
              :disabled="!hasOutline"
              style="flex:1; padding: 8px 10px; background: var(--accent); color: white; border: none; border-radius: 6px; cursor: pointer; font-size: 13px;"
            >🎬 开始演绎</button>
            <button
              v-if="!isRunning"
              class="btn-restart-production"
              @click="reActProduction"
              :disabled="!hasOutline"
              style="padding: 8px 10px; background: var(--bg-tertiary); color: var(--text-primary); border: 1px solid var(--border); border-radius: 6px; cursor: pointer; font-size: 13px;"
            >🔄 重新演绎</button>
            <span v-if="parsedScenes.length > 0" style="font-size:11px;color:var(--text-secondary);padding:0 6px;">(保留场景)</span>
            <button
              v-if="hasResumableState && !isRunning"
              class="btn-reset-production"
              @click="confirmResetProduction"
              style="padding: 8px 10px; background: var(--bg-tertiary); color: var(--text-secondary); border: 1px solid var(--border); border-radius: 6px; cursor: pointer; font-size: 13px;"
            >🗑️ 重置</button>

            <button
              v-if="!isRunning"
              class="btn-reparse-production"
              @click="hardResetProduction"
              :disabled="!hasOutline"
              style="padding: 8px 10px; background: var(--bg-tertiary); color: var(--text-secondary); border: 1px solid var(--border); border-radius: 6px; cursor: pointer; font-size: 13px;"
            >♻️ 重新解析</button>            <span v-if="isRunning" style="flex:1; text-align:center; color:var(--accent); font-size:13px; padding:8px;">⏳ 演绎中...</span>
          </div>
        </div>
      </div>

      <div class="resize-handle" @mousedown="onMouseDown(0, $event)"></div>

    <!-- 对话/演绎区域 -->
      <div class="dialogue-area" :style="{ width: sizes[1] + '%' }" ref="dialogueAreaRef">
        <div class="dialogue-panel">
          <div class="panel-header">
            <h3>💬 演绎日志</h3>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <div v-if="activeCharacters.length" class="onstage-bar">
                <span v-for="ch in activeCharacters" :key="ch.id" class="onstage-chip">{{ ch.avatar }} {{ ch.name }}</span>
              </div>
              <span class="status-dot" :class="isRunning ? 'running' : 'idle'"></span>
              <span>{{ isRunning ? '演绎中' : '待机' }}</span>
              <button class="view-toggle-btn" @click="showTimelineView = !showTimelineView" :title="showTimelineView ? '切换群聊视图' : '切换时间线视图'">{{ showTimelineView ? '💬 群聊' : '📋 列表' }}</button>
            </div>
          </div>

          <!-- ===== 群聊视图 ===== -->
          <div v-if="!showTimelineView" class="group-chat" ref="messagesRef">
            <div v-if="dialogueLog.length === 0 && !streamingStatus.active" class="empty-hint">
              {{ hasOutline ? '等待总导演分析剧本...' : '暂无剧本,无法开始演绎' }}
            </div>
            <template v-for="(group, gIdx) in chatMessageGroups" :key="gIdx">
              <div v-if="group.type === 'system'" class="chat-system-block">
                <div class="chat-system-line">{{ group.messages[0].content }}</div>
              </div>
              <div v-else class="chat-turn" :class="'ct-' + group.speakerRole">
                <div class="ct-avatar-area">
                  <div class="ct-avatar">{{ group.avatar }}</div>
                  <div class="ct-name">{{ group.speakerName }}</div>
                </div>
                <div class="ct-messages">
                  <div
                    v-for="msg in group.messages"
                    :key="msg.id"
                    class="ct-bubble"
                    :class="{
                      'ct-bubble-self': group.speakerRole === 'actor_a' || group.speakerRole === 'actor_b',
                      'ct-bubble-director': group.speakerRole === 'director',
                      'ct-bubble-narrator': group.speakerRole === 'narrator',
                      'ct-bubble-typing': isMsgStreaming(msg)
                    }"
                    @click="msg.type === 'dialogue' ? toggleDialogueExpand(msg.id) : null"
                  >
                    <span v-if="msg.sceneTitle || msg.eventIndex" class="bubble-meta">
                      <span v-if="msg.sceneTitle" class="bubble-scene">{{ msg.sceneTitle }}</span>
                      <span v-if="msg.eventIndex" class="bubble-event">事件{{ msg.eventIndex }}</span>
                    </span>
                    <span v-if="isMsgStreaming(msg)" class="streaming-dot">✍</span>
                    <div class="ct-bubble-text">{{ msg.content }}</div>
                  </div>
                </div>
              </div>
            </template>
          </div>

          <!-- ===== 时间线视图 ===== -->
          <div v-else class="battle-log" ref="messagesRef">
            <div v-if="dialogueLog.length === 0 && !streamingStatus.active" class="empty-hint">
              {{ hasOutline ? '等待总导演分析剧本...' : '暂无剧本,无法开始演绎' }}
            </div>
            <div
              v-for="msg in dialogueLog"
              :key="msg.id"
              class="timeline-item"
              :class="['tl-' + msg.role, { 'tl-active': isMsgStreaming(msg) }]"
              @click="msg.type === 'dialogue' ? toggleDialogueExpand(msg.id) : null"
            >
              <div class="tl-header">
                <span class="tl-icon">{{ dialogueIcon(msg.role) }}</span>
                <span class="tl-role">{{ msg.speaker }}</span>
                <span v-if="msg.sceneTitle" class="tl-round">{{ msg.sceneTitle }}</span>
                <span v-if="msg.eventIndex" class="tl-round">事件{{ msg.eventIndex }}</span>
                <span v-if="isMsgStreaming(msg)" class="streaming-indicator">✍</span>
                <span v-if="msg.type === 'dialogue'" class="tl-caret">{{ dialogueExpandedId === msg.id ? '▼' : '▶' }}</span>
              </div>
              <div class="tl-summary" :class="{ typing: isMsgStreaming(msg) }">
                {{ msg.summary || (msg.content.length > 120 ? msg.content.slice(0, 120) + '...' : msg.content) }}
              </div>
              <div v-if="dialogueExpandedId === msg.id && msg.type === 'dialogue'" class="tl-body">{{ msg.content }}</div>
            </div>
          </div>
        </div>

        <div class="resize-handle-h" @mousedown="onMouseDownV(0, $event)"></div>

        <!-- 当前场景面板 -->
        <div class="outline-panel" :style="{ height: sizesV[1] + '%' }">
          <div class="panel-header">
            <h3>📋 当前场景</h3>
            <span v-if="currentScene" class="scene-indicator">场景 {{ currentSceneIndex + 1 }} / {{ totalScenes }}</span>
          </div>
          <div class="outline-content">
            <!-- 展开完整剧本 -->
            <button v-if="outlineRawContent" class="btn-expand-script" @click="toggleScriptExpand">
              {{ scriptExpanded ? '收起完整剧本 ▲' : '展开完整剧本 ▼' }}
            </button>
            <div v-if="scriptExpanded && outlineRawContent" class="script-full-text">{{ outlineRawContent }}</div>

            <div v-if="currentScene" class="scene-display">
              <h4 class="scene-title">{{ currentScene.title }}</h4>
              <div class="scene-events">
                <div
                  v-for="(event, idx) in currentScene.events"
                  :key="idx"
                  class="event-item"
                  :class="{ completed: idx < (sceneEventProgress.get(currentSceneIndex) ?? 0), active: idx === (sceneEventProgress.get(currentSceneIndex) ?? 0) }"
                >
                  <span class="event-num">{{ idx + 1 }}</span>
                  <span class="event-desc">{{ event }}</span>
                </div>
              </div>
            </div>
            <div v-else-if="hasOutline" class="empty-hint">等待总导演解析场景...</div>
          </div>
        </div>
      </div>

      <div class="resize-handle" @mousedown="onMouseDown(1, $event)"></div>

      <!-- 总导演判定/调度日志 + 监制评估 + 场景进度 -->
      <div class="chapters-panel" :style="{ width: sizes[2] + '%' }" ref="chaptersRef">
        <!-- 总导演判定区 -->
        <div class="manuscript-area" :style="{ height: sizesR[0] + '%' }">
          <div class="panel-header">
            <h3>📊 总导演判定</h3>
            <span class="writer-status">{{ judgments.length }} 次判定</span>
          </div>
          <div class="debate-content" ref="debateRef">
            <div v-if="judgments.length === 0" class="empty-hint" style="padding:40px 20px">等待演绎开始...</div>
            <div
              v-for="entry in judgments"
              :key="entry.id"
              class="timeline-item"
              :class="'tl-director'"
            >
              <div class="tl-header">
                <span class="tl-icon">{{ entry.action.includes('redo') ? '🔄' : '✅' }}</span>
                <span class="tl-role">{{ entry.action }}</span>
                <span class="tl-time">{{ entry.timestamp }}</span>
              </div>
              <div class="tl-summary">场景{{ entry.eventIndex + 1 }}: {{ entry.sceneTitle }}</div>
              <div v-if="entry.actorOrder?.length" class="tl-detail">调度: {{ entry.actorOrder.join(' → ') }}</div>
            </div>
          </div>
        </div>

        <div class="resize-handle-h" @mousedown="onMouseDownR(0, $event)"></div>
        <!-- 监制评估区 -->
        <div class="audit-area" :style="{ height: sizesR[1] + '%' }">
          <div class="panel-header">
            <h3>📊 监制评估</h3>
            <span class="writer-status">{{ auditResults.length }} 次审核 · {{ lastSceneAuditResult ? (lastSceneAuditResult.passed ? '✅ PASS' : '❌ FAIL') : '⏳ 等待中...' }}</span>
          </div>
          <div v-if="auditResults.length > 0" class="audit-result-content">
            <div v-for="(ar, ai) in [...auditResults].reverse()" :key="ar.id" class="audit-history-item" :class="{ 'audit-latest': ai === 0 }">
              <div class="audit-hist-header">
                <span class="audit-hist-index">#{{ auditResults.length - ai }}</span>
                <span class="audit-hist-time">{{ ar.timestamp }}</span>
                <span class="audit-badge" :class="ar.passed ? 'badge-pass' : 'badge-fail'">{{ ar.passed ? '✅ PASS' : '❌ FAIL' }}</span>
              </div>
              <!-- 总分大数字 -->
              <div class="audit-score-hero">
                <div class="audit-score-circle" :class="auditScoreClass(ar.score)">
                  <span class="audit-score-big">{{ ar.score }}</span>
                  <span class="audit-score-unit">/100</span>
                </div>
              </div>
              <!-- 各维度详细评分 -->
              <div class="audit-dim-list">
                <div v-for="(dim, i) in ar.dimensions" :key="i" class="audit-dim-item">
                  <div class="audit-dim-row">
                    <span class="audit-dim-name">{{ dim.name }}</span>
                    <span class="audit-dim-score-badge" :class="auditDimScoreClass(dim.score, dim.maxScore || 100)">
                      {{ dim.score }}/{{ dim.maxScore || 100 }}
                    </span>
                  </div>
                  <div class="audit-dim-bar-wrap">
                    <div class="audit-dim-bar" :class="auditDimScoreClass(dim.score, dim.maxScore || 100)" :style="{ width: (dim.score / (dim.maxScore || 100) * 100) + '%' }"></div>
                  </div>
                  <div class="audit-dim-reason">{{ dim.reason }}</div>
                </div>
              </div>
              <!-- 底部审查信息 -->
              <div v-if="ar.reason" class="audit-reason-line"><strong>📝 理由:</strong>{{ ar.reason }}</div>
              <div v-if="ar.missing && ar.missing !== '无'" class="audit-missing-line"><strong>⚠️ 缺失:</strong>{{ ar.missing }}</div>
              <div v-if="ar.fabricated && ar.fabricated !== '无'" class="audit-fabricated-line"><strong>🚨 编造:</strong>{{ ar.fabricated }}</div>
            </div>
          </div>
          <div v-else class="empty-hint" style="padding:20px">等待监制审核...</div>
        </div>

        <div class="resize-handle-h" @mousedown="onMouseDownR(1, $event)"></div>
        <!-- 场景进度 -->
        <div class="scenes-area" :style="{ height: sizesR[2] + '%' }">
          <div class="panel-header">
            <h3>📈 场景进度</h3>
            <span class="writer-status">{{ scenes.length }} 场景</span>
          </div>
          <div class="chapters-list">
            <div
              v-for="(scene, index) in scenes"
              :key="index"
              class="timeline-item chapter-card"
              :class="{ 'tl-active': index === currentSceneIndex }"
              @click="currentSceneIndex = index"
            >
              <div class="tl-header">
                <span class="tl-icon">🎬</span>
                <span class="tl-role">场景{{ index + 1 }}</span>
                <span v-if="scene.events?.length > 0" class="tl-round">{{ scene.events.length }}事件</span>
                <span v-else class="tl-round" style="color:var(--text-secondary)">解析中...</span>
                <span class="tl-caret">{{ index === currentSceneIndex ? '▼' : '▶' }}</span>
              </div>
              <div class="tl-summary">{{ scene.title || '等待解析...' }}</div>
            </div>
          </div>
          <div class="empty-hint" v-if="scenes.length === 0">暂无场景,等待总导演解析...</div>
        </div>
      </div>
    </div>
  </div>

  <!-- 日志面板 -->
  <div v-if="showLogs" class="log-panel-overlay" @click.self="showLogs = false">
    <div class="log-panel">
      <div class="log-panel-header">
        <span>📋 实时日志</span>
        <button class="log-close-btn" @click="showLogs = false">✕</button>
      </div>
      <div class="log-list">
        <div v-for="(log, idx) in logs" :key="idx" class="log-entry" :class="'log-' + log.level">
          <span class="log-time">{{ log.timestamp }}</span>
          <span class="log-cat">[{{ log.category }}]</span>
          <span class="log-msg">{{ log.message }}</span>
          <span v-if="log.details" class="log-detail">{{ log.details }}</span>
        </div>
        <div v-if="logs.length === 0" class="log-empty">暂无日志</div>
      </div>
    </div>
  </div>




  <!-- 日志按钮 -->
  <button class="log-floating-btn" @click="showLogs = !showLogs" :title="'查看日志'">
    📋 {{ logs.length }}
  </button>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useResizable, useResizableV } from '@/composables/useResizable'
import { useProduction } from '@/composables/useProduction'

const {
  containerRef,
  dialogueAreaRef,
  chaptersRef,
  messagesRef,
  characters,
  expandedCharId,
  dialogueLog,
  showTimelineView,
  isRunning,
  logs,
  showLogs,
  auditResults,
  outlineRawContent,
  scenes,
  currentSceneIndex,
  sceneEventProgress,
  hasResumableState,
  dialogueExpandedId,
  scriptExpanded,
  parsedScenes,
  judgments,
  hasOutline,
  activeCharacters,
  chatMessageGroups,
  lastSceneAuditResult,
  totalScenes,
  currentScene,
  streamingStatus,
  toggleScriptExpand,
  toggleCharExpand,
  toggleDialogueExpand,
  dialogueIcon,
  isMsgStreaming,
  auditScoreClass,
  auditDimScoreClass,
  startProduction,
  reActProduction,
  confirmResetProduction,
  hardResetProduction
} = useProduction()

// 本地 UI 辅助：仅用于模板拖拽与局部滚动
const debateRef = ref<HTMLElement | null>(null)
const { sizes, onMouseDown } = useResizable([20, 50, 30], () => containerRef.value)
const { sizes: sizesV, onMouseDown: onMouseDownV } = useResizableV([60, 40], () => dialogueAreaRef.value)
const { sizes: sizesR, onMouseDown: onMouseDownR } = useResizableV([35, 30, 35], () => chaptersRef.value)
</script>

<style scoped>
.production-factory { flex: 1; display: flex; flex-direction: column; background: var(--bg); min-height: 0; }
.factory-header { padding: 12px 24px; border-bottom: 1px solid var(--border); }
.factory-header h2 { margin: 0; font-size: 18px; }
.factory-header .subtitle { margin: 2px 0 0; font-size: 13px; color: var(--text-secondary); }
.factory-layout { flex: 1; display: flex; align-items: stretch; overflow: hidden; }

.resize-handle { width: 4px; background: var(--border); cursor: col-resize; flex-shrink: 0; }
.resize-handle-h { height: 4px; background: var(--border); cursor: row-resize; flex-shrink: 0; }

.characters-panel { display: flex; flex-direction: column; background: var(--bg-tertiary); min-width: 0; }
.panel-header { padding: 10px 12px; border-bottom: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; }
.panel-header h3 { margin: 0; font-size: 14px; font-weight: 600; }
.agent-status, .outline-status, .writer-status { font-size: 12px; color: var(--text-secondary); }
.character-list { flex: 1; overflow-y: auto; padding: 8px; }

.character-item { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 6px; cursor: pointer; transition: background 0.2s; }
.character-item:hover { background: var(--bg-hover); }
.character-item.speaking { background: var(--accent-bg); animation: pulse 1.5s infinite; }
@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.7; } }

.char-avatar { width: 32px; height: 32px; border-radius: 50%; background: var(--accent); color: white; display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 600; flex-shrink: 0; }
.char-info { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.char-name { font-size: 13px; font-weight: 500; color: var(--text); }
.char-role { font-size: 11px; color: var(--text-secondary); }
.char-expand-icon { font-size: 10px; color: var(--text-secondary); }

.empty-hint { padding: 20px; text-align: center; color: var(--text-secondary); font-size: 13px; }

.dialogue-area { display: flex; flex-direction: column; min-width: 0; background: var(--bg); }
.dialogue-panel { flex: 1; display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
.dialogue-status { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text-secondary); }
.status-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--text-secondary); }
.status-dot.running { background: var(--success); animation: blink 1s infinite; }
@keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }

.battle-log { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 8px; }

/* 时间线样式 */
.timeline-item { border-left: 3px solid var(--border); padding: 8px 12px; background: var(--bg-tertiary); border-radius: 0 6px 6px 0; cursor: pointer; transition: all 0.2s; }
.timeline-item:hover { background: var(--bg-hover); }
.timeline-item.tl-active { animation: pulse-border 1.5s infinite; }
@keyframes pulse-border { 0%, 100% { border-left-color: var(--accent); } 50% { border-left-color: var(--accent-light); } }

.tl-director { border-left-color: #a78bfa; }
.tl-actor_a { border-left-color: #f59e0b; }
.tl-actor_b { border-left-color: #60a5fa; }
.tl-character { border-left-color: #10b981; }
.tl-narrator { border-left-color: #8b5cf6; }
.tl-system { border-left-color: var(--border); }

.tl-header { display: flex; align-items: center; gap: 8px; font-size: 12px; margin-bottom: 4px; }
.tl-icon { font-size: 14px; }
.tl-role { font-weight: 600; color: var(--text); }
.tl-round { color: var(--text-secondary); font-size: 11px; }
.streaming-indicator { animation: blink 1s infinite; color: var(--accent); }
.tl-caret { margin-left: auto; font-size: 10px; color: var(--text-secondary); }

.tl-summary { font-size: 13px; color: var(--text-secondary); line-height: 1.5; }
.tl-summary.typing::after { content: '|'; animation: blink 0.8s infinite; }
.tl-body { margin-top: 8px; padding: 10px; background: var(--bg); border-radius: 4px; font-size: 13px; line-height: 1.6; white-space: pre-wrap; max-height: 300px; overflow-y: auto; }

.char-detail-text { margin: 0; font-family: inherit; font-size: 12px; line-height: 1.6; white-space: pre-wrap; }

.outline-panel { display: flex; flex-direction: column; background: var(--bg-tertiary); border-top: 1px solid var(--border); min-height: 0; }
.scene-indicator { font-size: 12px; color: var(--text-secondary); }
.outline-content { flex: 1; overflow-y: auto; padding: 12px; }
.resume-hint { font-size: 12px; color: var(--text-secondary); margin-bottom: 8px; padding: 6px 10px; background: var(--bg-tertiary); border-radius: 4px; }
.btn-row { display: flex; gap: 8px; }
.btn-expand-script { background: none; border: 1px solid var(--border); border-radius: 4px; padding: 4px 10px; font-size: 12px; color: var(--text-secondary); cursor: pointer; margin-bottom: 8px; }
.btn-expand-script:hover { border-color: var(--accent); color: var(--accent); }
.script-full-text { font-size: 12px; line-height: 1.6; color: var(--text); white-space: pre-wrap; max-height: 300px; overflow-y: auto; background: var(--bg-tertiary); padding: 8px; border-radius: 4px; }
.scene-display { display: flex; flex-direction: column; gap: 12px; }
.scene-title { margin: 0; font-size: 14px; font-weight: 600; color: var(--text); }
.scene-events { display: flex; flex-direction: column; gap: 6px; }
.event-item { display: flex; align-items: center; gap: 8px; padding: 6px 10px; background: var(--bg); border-radius: 4px; font-size: 12px; }
.event-item.completed { opacity: 0.5; text-decoration: line-through; }
.event-item.active { background: var(--accent-bg); border: 1px solid var(--accent); }
.event-num { width: 20px; height: 20px; border-radius: 50%; background: var(--border); display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 600; }
.event-item.active .event-num { background: var(--accent); color: white; }
.event-desc { flex: 1; color: var(--text); }

.chapters-panel { display: flex; flex-direction: column; background: var(--bg-tertiary); min-width: 0; overflow: hidden; }
.manuscript-area { flex: none; display: flex; flex-direction: column; overflow: hidden; }
.manuscript-content { flex: 1; overflow-y: auto; padding: 20px; }
.novel-text { line-height: 1.9; color: var(--text); white-space: pre-wrap; font-size: 14px; text-indent: 2em; }
.audit-area { flex: none; display: flex; flex-direction: column; overflow: hidden; }
.audit-result-content { flex: 1; overflow-y: auto; padding: 10px 12px; }
.audit-history-item { padding: 10px; margin-bottom: 8px; border-radius: 6px; border: 1px solid var(--border, #e0e0e0); background: var(--bg-secondary); }
.audit-history-item.audit-latest { border-color: var(--accent, #3b82f6); background: var(--bg-tertiary); }
.audit-hist-header { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: 12px; }
.audit-hist-index { font-weight: 700; color: var(--text-secondary); }
.audit-hist-time { color: var(--text-secondary); }
.audit-score-hero { display: flex; justify-content: center; margin-bottom: 14px; }
.audit-score-circle { width: 72px; height: 72px; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; border: 3px solid; transition: all 0.3s; }
.audit-score-circle.audit-score-high { border-color: var(--success, #4caf50); background: rgba(76,175,80,0.08); }
.audit-score-circle.audit-score-mid { border-color: var(--warning, #f59e0b); background: rgba(251,191,36,0.08); }
.audit-score-circle.audit-score-low { border-color: var(--danger, #f44336); background: rgba(244,67,54,0.08); }
.audit-score-big { font-size: 26px; font-weight: 800; line-height: 1; }
.audit-score-circle.audit-score-high .audit-score-big { color: var(--success, #4caf50); }
.audit-score-circle.audit-score-mid .audit-score-big { color: var(--warning, #f59e0b); }
.audit-score-circle.audit-score-low .audit-score-big { color: var(--danger, #f44336); }
.audit-score-unit { font-size: 11px; color: var(--text-secondary, #888); line-height: 1; }
.audit-badge { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 10px; letter-spacing: 0.5px; }
.badge-pass { background: var(--success, #4caf50); color: #fff; }
.badge-fail { background: var(--danger, #f44336); color: #fff; }
.audit-dim-list { display: flex; flex-direction: column; gap: 8px; }
.audit-dim-item { padding: 6px 0; border-bottom: 1px solid var(--border, #eee); }
.audit-dim-item:last-child { border-bottom: none; }
.audit-dim-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
.audit-dim-name { font-size: 13px; color: var(--text-primary); font-weight: 500; }
.audit-dim-score-badge { font-size: 12px; font-weight: 700; padding: 1px 8px; border-radius: 8px; }
.audit-dim-score-badge.audit-score-high { background: rgba(76,175,80,0.12); color: var(--success, #4caf50); }
.audit-dim-score-badge.audit-score-mid { background: rgba(251,191,36,0.12); color: var(--warning, #f59e0b); }
.audit-dim-score-badge.audit-score-low { background: rgba(244,67,54,0.12); color: var(--danger, #f44336); }
.audit-dim-bar-wrap { height: 4px; background: var(--border, #e0e0e0); border-radius: 2px; overflow: hidden; margin-bottom: 3px; }
.audit-dim-bar { height: 100%; border-radius: 2px; transition: width 0.5s ease; }
.audit-dim-bar.audit-score-high { background: linear-gradient(90deg, var(--success, #4caf50), #4ade80); }
.audit-dim-bar.audit-score-mid { background: linear-gradient(90deg, var(--warning, #fbbf24), #f59e0b); }
.audit-dim-bar.audit-score-low { background: linear-gradient(90deg, var(--danger, #f44336), #f87171); }
.audit-dim-reason { font-size: 11px; color: var(--text-secondary, #888); line-height: 1.4; }
.audit-reason-line { margin-top: 8px; font-size: 13px; }
.audit-missing-line { margin-top: 4px; font-size: 13px; color: var(--warning, #ff9800); }
.audit-fabricated-line { margin-top: 4px; font-size: 13px; color: var(--danger, #f44336); }
.scenes-area { flex: none; display: flex; flex-direction: column; overflow: hidden; }
.chapters-list { flex: 1; overflow-y: auto; padding: 8px; }
.chapter-item { padding: 10px 12px; border-radius: 6px; cursor: pointer; transition: background 0.2s; margin-bottom: 4px; }
.chapter-item:hover { background: var(--bg-hover); }
.chapter-item.active { background: var(--accent-bg); border-left: 3px solid var(--accent); }
.chapter-item.completed { border-left: 3px solid var(--success); }
.chapter-title { font-size: 13px; font-weight: 500; color: var(--text); margin-bottom: 4px; }
.chapter-meta { display: flex; justify-content: space-between; font-size: 11px; color: var(--text-secondary); }
.word-count { color: var(--success); }
.pending { color: var(--text-secondary); font-style: italic; }

.char-detail-panel { padding: 10px 14px; margin: 4px 0 8px; background: var(--bg); border: 1px solid var(--border); border-radius: 6px; }
.char-detail-name { font-weight: 600; font-size: 13px; color: var(--accent); margin-bottom: 6px; }
.char-detail-profile { font-size: 12px; line-height: 1.6; color: var(--text-secondary); white-space: pre-wrap; }

.btn-reload-outline { background: none; border: none; cursor: pointer; font-size: 14px; padding: 4px; border-radius: 4px; }
.btn-reload-outline:hover { background: var(--bg-hover); }

.expand-hint {
  font-size: 11px;
  color: var(--accent);
  cursor: pointer;
  margin-top: 4px;
}
.tl-full {
  margin-top: 8px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-primary);
  white-space: pre-wrap;
  word-break: break-word;
}

/* 章节展开卡片 */
.chapter-card { cursor: pointer; }
.chapter-card:hover { background: var(--bg-hover); }
.chapter-expanded {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
}
.chapter-full-text {
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-primary);
  max-height: 400px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-word;
}

/* 日志面板 */
.log-floating-btn {
  position: fixed;
  bottom: 20px;
  right: 20px;
  width: 48px;
  height: 48px;
  border-radius: 24px;
  background: var(--accent, #6366f1);
  color: white;
  border: none;
  cursor: pointer;
  font-size: 14px;
  box-shadow: 0 4px 12px rgba(0,0,0,0.3);
  z-index: 1000;
  transition: transform 0.2s;
}
.log-floating-btn:hover { transform: scale(1.1); }

.log-panel-overlay {
  position: fixed;
  top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(0,0,0,0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1001;
}

.log-panel {
  width: 90%;
  max-width: 800px;
  max-height: 80%;
  background: var(--bg, #1e1e2e);
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 8px 32px rgba(0,0,0,0.5);
}

.log-panel-header {
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-weight: 600;
}

.log-close-btn {
  background: none;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  font-size: 18px;
}

.log-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
  max-height: 500px;
}

.log-entry {
  padding: 6px 8px;
  border-radius: 4px;
  margin-bottom: 4px;
  font-size: 12px;
  font-family: monospace;
  background: var(--bg-tertiary);
}

.log-entry.log-error { border-left: 3px solid #ef4444; }
.log-entry.log-warn { border-left: 3px solid #f59e0b; }
.log-entry.log-success { border-left: 3px solid #22c55e; }
.log-entry.log-info { border-left: 3px solid #3b82f6; }

.log-time { color: var(--text-secondary); margin-right: 8px; }
.log-cat { color: #a78faa; margin-right: 8px; }
.log-msg { color: var(--text-primary); }
.log-detail { color: var(--text-secondary); display: block; margin-top: 4px; }

.log-empty { color: var(--text-secondary); text-align: center; padding: 40px; }

/* ===== 群聊视图样式 ===== */
.group-chat {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* 系统消息分隔块 */
.chat-system-block {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin: 8px 0;
}
.chat-system-line {
  font-size: 11px;
  color: var(--text-secondary);
  background: var(--bg-tertiary);
  padding: 4px 12px;
  border-radius: 10px;
  white-space: pre-wrap;
  max-width: 100%;
  text-align: center;
  line-height: 1.5;
}

/* 发言群组 */
.chat-turn {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 4px 0;
}
.chat-turn.ct-system { display: none; } /* 系统消息已在上面单独处理 */

/* 头像区 */
.ct-avatar-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 44px;
  flex-shrink: 0;
}
.ct-avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  background: var(--bg-tertiary);
  border: 2px solid var(--border);
}
.ct-director .ct-avatar { border-color: #8b5cf6; background: rgba(139,92,246,0.15); }
.ct-actor_a .ct-avatar { border-color: #3b82f6; background: rgba(59,130,246,0.15); }
.ct-actor_b .ct-avatar { border-color: #ec4899; background: rgba(236,72,153,0.15); }
.ct-narrator .ct-avatar { border-color: #10b981; background: rgba(16,185,129,0.15); }
.ct-character .ct-avatar { border-color: #f59e0b; background: rgba(245,158,11,0.15); }
.ct-name {
  font-size: 10px;
  color: var(--text-secondary);
  text-align: center;
  margin-top: 2px;
  max-width: 44px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 消息区 */
.ct-messages {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding-top: 2px;
}

/* 气泡 */
.ct-bubble {
  position: relative;
  padding: 6px 10px;
  border-radius: 10px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-primary);
  background: var(--bg-tertiary);
  border: 1px solid var(--border);
  max-width: 85%;
}

/* 总导演气泡 */
.ct-director .ct-bubble {
  background: rgba(139,92,246,0.12);
  border-color: rgba(139,92,246,0.3);
}

/* 演员A气泡 */
.ct-actor_a .ct-bubble {
  background: rgba(59,130,246,0.12);
  border-color: rgba(59,130,246,0.3);
  border-radius: 10px 10px 10px 2px;
}

/* 演员B气泡 */
.ct-actor_b .ct-bubble {
  background: rgba(236,72,153,0.12);
  border-color: rgba(236,72,153,0.3);
  border-radius: 10px 10px 2px 10px;
}

/* 旁白/叙述气泡 */
.ct-narrator .ct-bubble {
  background: rgba(16,185,129,0.10);
  border-color: rgba(16,185,129,0.3);
  font-style: italic;
}

/* 角色登场气泡 */
.ct-character .ct-bubble {
  background: rgba(245,158,11,0.10);
  border-color: rgba(245,158,11,0.3);
  font-size: 12px;
}

/* 打字中气泡 */
.ct-bubble-typing {
  animation: bubblePulse 1.2s ease-in-out infinite;
}
@keyframes bubblePulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.6; }
}

/* 气泡内元数据 */
.bubble-meta {
  display: block;
  font-size: 10px;
  color: var(--text-secondary);
  margin-bottom: 2px;
}
.bubble-scene { margin-right: 6px; }
.bubble-event { margin-left: 6px; }
.streaming-dot {
  display: inline-block;
  margin-right: 4px;
  animation: blink 0.8s ease-in-out infinite;
}
@keyframes blink { 0%,100%{opacity:1} 50%{opacity:0.3} }

.ct-bubble-text { color: var(--text-primary); word-break: break-word; white-space: pre-wrap; }

/* 上场角色指示条 */
.onstage-bar {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}
.onstage-chip {
  padding: 2px 6px;
  border-radius: 10px;
  background: rgba(99,102,241,0.15);
  border: 1px solid rgba(99,102,241,0.3);
  font-size: 11px;
  color: var(--accent);
}

/* 视图切换按钮 */
.view-toggle-btn {
  background: var(--bg-tertiary);
  border: 1px solid var(--border);
  color: var(--text-secondary);
  border-radius: 6px;
  padding: 3px 8px;
  font-size: 11px;
  cursor: pointer;
}
.view-toggle-btn:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}


.btn-reparse-production:hover { background: var(--danger, #e74c3c) !important; color: white !important; border-color: var(--danger, #e74c3c) !important; }
</style>
