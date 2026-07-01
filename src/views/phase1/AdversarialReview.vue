<template>
  <div class="adversarial-factory">
    <div class="factory-header">
      <h2>📜 剧本工厂</h2>
      <p class="subtitle">三审制：编剧→审稿→监制 | 90分通过 | 谁出错谁重跑</p>
    </div>

    <!-- 灵感输入 -->
    <div class="seed-area">
      <textarea
        v-model="projectStore.currentSeedPrompt"
        class="seed-input"
        placeholder="输入你的灵感：一个模糊的想法、一个场景、一个人物、一个问题..."
        :disabled="isPending || projectStore.workflow.isProcessing"
      ></textarea>
      <div class="seed-meta">
        <span class="meta-hint">完整世界观 + 三幕剧情 + 角色设定 · {{ studioProfileStatus }}</span>
        <div class="seed-actions">
          <button class="btn-reset" @click="resetUI" :disabled="isPending">重置</button>
          <button class="btn-start" @click="startAdversarial" :disabled="isPending || projectStore.workflow.isProcessing || !projectStore.currentSeedPrompt.trim()">
            开始对抗
          </button>
        </div>
      </div>
    </div>

    <!-- ★ 设定文件导入区 -->
    <div class="settings-import-area">
      <div class="settings-header" @click="settingsExpanded = !settingsExpanded">
        <span class="settings-title">📋 设定文件导入<span v-if="projectStore.settingFiles.length" class="settings-count">{{ projectStore.settingFiles.length }}</span></span>
        <span class="settings-toggle">{{ settingsExpanded ? '▾' : '▸' }}</span>
      </div>
      <transition name="slide">
        <div v-if="settingsExpanded" class="settings-body">
          <div class="settings-list">
            <div v-for="sf in projectStore.settingFiles" :key="sf.id" class="setting-item">
              <div class="setting-item-header">
                <input v-model="sf.label" class="setting-label-input" placeholder="设定名称（如：世界观设定）" :disabled="isPending || projectStore.workflow.isProcessing" />
                <button class="setting-remove-btn" @click="projectStore.removeSettingFile(sf.id)" :disabled="isPending || projectStore.workflow.isProcessing">✕</button>
              </div>
              <textarea v-model="sf.content" class="setting-content-input" placeholder="粘贴或输入设定内容..." :disabled="isPending || projectStore.workflow.isProcessing" rows="4"></textarea>
            </div>
          </div>
          <div class="settings-actions">
            <button class="btn-add-setting" @click="addSettingSlot" :disabled="isPending || projectStore.workflow.isProcessing">+ 添加设定</button>
            <button class="btn-upload-setting" @click="triggerFileUpload" :disabled="isPending || projectStore.workflow.isProcessing">📁 从文件加载</button>
            <input ref="settingFileInput" type="file" accept=".md,.txt,.json" style="display:none" @change="onSettingFileSelected" multiple />
          </div>
        </div>
      </transition>
    </div>

    <!-- 三栏布局 -->
    <div class="factory-layout" ref="containerRef">
      <!-- 左栏：时间线 -->
      <div class="battle-panel" :style="{ width: leftWidth }">
        <!-- 流式状态条（显示当前流式状态，是流式输出的一部分）-->
        <div v-if="streamingHint" class="streaming-hint-bar">{{ streamingHint }}</div>
        <div class="battle-log" ref="battleRef">
          <div v-if="projectStore.timeline.length === 0 && !streamingHint" class="empty-hint">
            对抗记录将显示在这里
          </div>
          <div
            v-for="item in projectStore.timeline"
            :key="item.id"
            class="timeline-item"
            :class="['tl-' + item.role, { 'tl-active': item.role === streamingRole }]"
            @click="toggleExpand(item.id)"
          >
            <div class="tl-header">
              <span class="tl-icon">{{ roleIcon(item.role) }}</span>
              <span class="tl-role">{{ item.speaker || roleName(item.role) }}</span>
              <span v-if="item.round" class="tl-round">第{{ item.round }}轮</span>
              <span v-if="item.score != null" class="tl-score" :class="scoreClass(item.score)">{{ item.score }}分</span>
              <span v-if="item.role === streamingRole" class="streaming-indicator">✍</span>
              <span class="tl-caret">{{ expandedId === item.id ? '▼' : '▶' }}</span>
            </div>
            <div class="tl-summary" :class="{ typing: item.role === streamingRole }">
              {{ item.summary || '(空)' }}
            </div>
            <div v-if="expandedId === item.id" class="tl-body">{{ item.content || '(无内容)' }}</div>
          </div>
        </div>
        <!-- 评分条 -->
        <div class="score-strip">
          <div class="score-strip-bar-wrap">
            <div class="score-strip-bar" :class="scoreClass(lastCriticScore)" :style="{ width: lastCriticScore + '%' }"></div>
          </div>
          <div class="score-strip-info">
            <span class="score-num" :class="scoreClass(lastCriticScore)">{{ lastCriticScore }}</span>
            <span class="denom">/100</span>
            <span v-if="projectStore.scriptRound > 0" class="round-badge">第{{ projectStore.scriptRound }}轮</span>
          </div>
        </div>
      </div>

      <!-- 拖拽分隔 -->
      <div class="resize-handle" @mousedown="onHResizeMouseDown0"></div>

      <!-- 中栏：编剧+审稿 -->
      <div class="outline-panel" :style="{ width: midWidth }">
        <div class="outline-split" ref="splitRef">
          <!-- 编剧区 -->
          <div class="split-section architect-section" :style="{ height: splitRatio + '%' }">
            <div class="section-label">
              <span class="section-icon">✍</span>
              <span>编剧</span>
              <span v-if="architectRound > 0" class="section-round">第{{ architectRound }}轮</span>
              <span v-if="lastRoundPassed !== null" class="section-badge" :class="lastRoundPassed ? 'status-pass' : 'status-fail'">
                {{ lastRoundPassed ? '通过 ✓' : '未通过 ✗' }} ({{ lastRoundPassed }})
              </span>
            </div>
            <div class="section-body">
              <div class="section-raw">
                <textarea class="raw-text" :class="{ streaming: streamingRole === 'architect' }" :value="architectContent" readonly placeholder="编剧输出将显示在这里..."></textarea>
                <span v-if="streamingRole === 'architect'" class="cursor-blink">|</span>
              </div>
            </div>
          </div>

          <!-- 拖拽手柄 -->
          <div class="split-handle" @mousedown="onSplitMouseDown"></div>

          <!-- 审稿区 -->
          <div class="split-section critic-section" :style="{ height: (100 - splitRatio) + '%' }">
            <div class="section-label">
              <span class="section-icon">🔍</span>
              <span>审稿</span>
              <span v-if="lastCriticRound > 0" class="section-round">第{{ lastCriticRound }}轮</span>
              <span v-if="lastCriticScore > 0" class="critic-score" :class="scoreClass(lastCriticScore)">{{ lastCriticScore }}分</span>
            </div>
            <div class="section-body">
              <div class="section-raw">
                <textarea class="raw-text" :class="{ streaming: streamingRole === 'critic' }" :value="lastCriticContent" readonly placeholder="审稿输出将显示在这里..."></textarea>
                <span v-if="streamingRole === 'critic'" class="cursor-blink">|</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 拖拽分隔 -->
      <div class="resize-handle" @mousedown="onHResizeMouseDown1"></div>

      <!-- 右栏：监制+操作 -->
      <div class="right-panel" :style="{ width: rightWidth }">
        <!-- 监制实时输出 -->
        <div class="right-section auditor-section">
          <div class="section-label">
            <span class="section-icon">⚖️</span>
            <span>监制</span>
            <span v-if="currentRound > 0" class="section-round">第{{ currentRound }}轮</span>
          </div>
          <div class="section-body">
            <div class="section-raw">
              <textarea class="raw-text" :class="{ streaming: streamingRole === 'auditor' }" :value="lastAuditorContent" readonly placeholder="监制判定将显示在这里..."></textarea>
              <span v-if="streamingRole === 'auditor'" class="cursor-blink">|</span>
            </div>
          </div>
        </div>

        <!-- 状态+操作 -->
        <div class="right-bottom">
          <!-- 流程状态 -->
          <div class="right-status-bar">
            <div v-if="hasError" class="error-box" style="margin:8px;">{{ errorMessage }}</div>
            <div v-else-if="projectStore.workflow.isProcessing" style="font-size:13px;color:var(--text-secondary);text-align:center;padding:8px;">{{ projectStore.workflow.message || '处理中...' }}</div>
            <div v-else-if="projectStore.scriptScore >= 90" style="font-size:13px;color:var(--success);text-align:center;font-weight:600;padding:8px;">✓ 已通过（{{ projectStore.scriptScore }}分）</div>
            <div v-else-if="projectStore.scriptRound > 0" style="font-size:13px;color:var(--text-muted);text-align:center;padding:8px;">第{{ projectStore.scriptRound }}轮 · {{ projectStore.scriptScore }}分</div>
            <div v-else style="font-size:13px;color:var(--text-muted);text-align:center;padding:8px;">等待开始</div>
          </div>

          <!-- 操作按钮 -->
          <div class="right-action-bar">
            <button class="btn-full-script" @click="generateFullScript" :disabled="projectStore.scriptScore < 90 || projectStore.workflow.isProcessing || isGeneratingFullScript">
              {{ isGeneratingFullScript ? '正在输出完整剧本...' : '📜 输出完整剧本' }}
            </button>
            <button class="btn-apply" @click="applyScript" :disabled="!fullScriptApproved || projectStore.workflow.isProcessing">应用大纲并进入出版工厂</button>
            <div class="history-hint">
              <span v-if="fullScriptApproved" style="color:var(--success)">✓ 完整剧本已通过审查，可进入出版工厂直接生成章节</span>
              <span v-else-if="projectStore.scriptScore >= 90">需先输出完整剧本并通过监制审查</span>
              <span v-else>评分≥90分后可输出完整剧本</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useProjectStore } from '@/stores/project'
import { useAgentStream } from '@/composables/useAgentStream'
import { useResizable, useResizableV } from '@/composables/useResizable'
import {
  buildArchitectPrompt,
  buildCriticPrompt,
  buildAuditorPrompt,
  parseScore,
  type OutlineMeta,
  type RoundRecord
} from '@/prompts/agents/adversarial'
import { readSharedFile, writeSharedFile } from '@/api/ipc'
import { useRouter } from 'vue-router'
import {
  createDefaultStudioProjectProfile,
  formatStudioProjectProfile,
  formatStudioBibleForPrompt,
  normalizeStudioBible,
  type StudioBible,
  type StudioProjectProfile
} from '@/utils/novelStudioArchitecture'
// ★ 直连 MiniMax API 后不再需要 clearSession/restartAllAgents

// ★ keep-alive 需要组件名
defineOptions({ name: 'AdversarialReview' })

const projectStore = useProjectStore()
const router = useRouter()
const { content, isStreaming, error, invokeStream, currentTaskId } = useAgentStream()

// ── Agent 目录名映射 ─────────────────────────────────────────
const WORKSPACE_MAP: Record<string, string> = {
  architect: 'Architect',
  critic: 'Critic',
  auditor: 'Auditor_Prime',
  master_director: 'Master_Director',
  actor_a: 'Actor_A',
  actor_b: 'Actor_B',
  chronicler: 'Chronicler',
}
function agentWorkspace(role: string) {
  return `D:\\Omni-Factory\\agents\\${WORKSPACE_MAP[role] || role}`
}

// 实时流式状态提示
const streamingHint = computed(() => {
  if (isStreaming.value) return '⏳ 正在生成...'
  if (streamingRole.value === 'architect') return '✍ 编剧正在撰写剧本大纲...'
  if (streamingRole.value === 'critic') return '🔍 审稿正在分析问题...'
  if (streamingRole.value === 'auditor') return '⚖️ 监制正在判定流程质量...'
  if (projectStore.workflow.isProcessing) return '⏳ ' + (projectStore.workflow.message || '处理中...')
  return ''
})

// ── 布局拖拽 ──────────────────────────────────────────────────
const containerRef = ref<HTMLElement | null>(null)
const battleRef = ref<HTMLElement | null>(null)
const splitRef = ref<HTMLElement | null>(null)
const { sizes, onMouseDown } = useResizable([33, 34, 33], () => containerRef.value)
const { sizes: splitSizes, onMouseDown: onVResizeMouseDown } = useResizableV([55, 45], () => splitRef.value)
const leftWidth = computed(() => sizes.value[0] + '%')
const midWidth = computed(() => sizes.value[1] + '%')
const rightWidth = computed(() => sizes.value[2] + '%')
const splitRatio = computed(() => splitSizes.value[0])

// 最新监制反馈
const latestAuditorEntry = computed(() => {
  const entries = projectStore.timeline.filter((i: any) => i.role === 'auditor')
  return entries.length > 0 ? entries[entries.length - 1] : null
})
const latestAuditorVerdict = computed(() => {
  const entry = latestAuditorEntry.value
  if (!entry) return null
  const text = entry.content || ''
  if (text.toLowerCase().includes('pass') && !text.toLowerCase().includes('abort') && !text.toLowerCase().includes('retry')) return 'pass'
  if (text.toLowerCase().includes('abort')) return 'abort'
  if (text.toLowerCase().includes('retry')) return 'retry'
  return 'unknown'
})
const auditorVerdictLabel = computed(() => {
  const v = latestAuditorVerdict.value
  if (v === 'pass') return { text: '✓ 流程正常', cls: 'verdict-pass' }
  if (v === 'abort') return { text: '✖ 流程终止', cls: 'verdict-abort' }
  if (v === 'retry') return { text: '↻ 需要重试', cls: 'verdict-retry' }
  return null
})
const auditorReason = computed(() => {
  const entry = latestAuditorEntry.value
  if (!entry) return ''
  const text = entry.content || ''
  const match = text.match(/判定理由[:：]\s*(.+)/i)
  return match ? match[1].trim().slice(0, 100) : ''
})
const onHResizeMouseDown0 = (e: MouseEvent) => onMouseDown(0, e)
const onHResizeMouseDown1 = (e: MouseEvent) => onMouseDown(1, e)
const onSplitMouseDown = (e: MouseEvent) => onVResizeMouseDown(0, e)

// ── UI 状态 ──────────────────────────────────────────────────
const isPending = ref(false)
const hasError = ref(false)
const errorMessage = ref('')
const expandedId = ref<string | null>(null)
const streamingContent = ref('')
const streamingSpeaker = ref('')

// ★ 设定文件导入区
const settingsExpanded = ref(false)
const settingFileInput = ref<HTMLInputElement | null>(null)
function addSettingSlot() {
  projectStore.addSettingFile('', '')
}
function triggerFileUpload() {
  settingFileInput.value?.click()
}
function onSettingFileSelected(e: Event) {
  const input = e.target as HTMLInputElement
  const files = input.files
  if (!files) return
  Array.from(files).forEach(file => {
    const reader = new FileReader()
    reader.onload = () => {
      const label = file.name.replace(/\.(md|txt|json)$/i, '')
      projectStore.addSettingFile(label, reader.result as string)
    }
    reader.readAsText(file)
  })
  input.value = ''
}

// ── 内部状态 ──────────────────────────────────────────────────
const architectContent = ref('')
const lastCriticContent = ref('')
const lastAuditorContent = ref('')
const architectRound = ref(0)
const lastCriticRound = ref(0)
const lastCriticScore = ref(0)
const currentRound = ref(0)
const streamingRole = ref('')
const lastRoundPassed = ref<boolean | null>(null)
const studioProjectProfile = ref<StudioProjectProfile | null>(null)
const studioProfileStatus = ref('未加载项目画像')
const studioProfilePrompt = computed(() => studioProjectProfile.value ? formatStudioProjectProfile(studioProjectProfile.value) : '')

const studioBible = ref<StudioBible | null>(null)
const studioBiblePrompt = computed(() => studioBible.value ? formatStudioBibleForPrompt(studioBible.value) : '')

// ── 完整剧本相关状态 ──
const fullScriptContent = ref('')
// fullScriptApproved 现在从 projectStore 获取，实现持久化
const fullScriptApproved = computed(() => projectStore.fullScriptApproved)
const isGeneratingFullScript = ref(false)

// 流式内容实时同步到各面板
watch([content, streamingRole], () => {
  if (streamingRole.value === 'architect') architectContent.value = content.value
  else if (streamingRole.value === 'critic') lastCriticContent.value = content.value
  else if (streamingRole.value === 'auditor') lastAuditorContent.value = content.value
})

// 流式输出时自动滚动 textarea 到底部
watch(content, () => {
  if (!isStreaming.value) return
  requestAnimationFrame(() => {
    const role = streamingRole.value
    const selector = role === 'architect' ? '.architect-section .raw-text'
      : role === 'critic' ? '.critic-section .raw-text'
      : role === 'auditor' ? '.auditor-section .raw-text'
      : null
    if (!selector) return
    const el = document.querySelector<HTMLTextAreaElement>(selector)
    if (el) el.scrollTop = el.scrollHeight
  })
})

// ── 评分辅助 ──────────────────────────────────────────────────
function scoreClass(score: number) {
  if (score >= 80) return 'score-high'
  if (score >= 50) return 'score-mid'
  return 'score-low'
}

function roleIcon(role: string) {
  return { architect: '✍', critic: '🔍', auditor: '⚖️', system: '⚙️' }[role] || '•'
}
function roleName(role: string) {
  return { architect: '编剧', critic: '审稿', auditor: '监制', system: '系统' }[role] || role
}

function toggleExpand(id: string) {
  expandedId.value = expandedId.value === id ? null : id
}

function scheduleScroll() {
  setTimeout(() => { if (battleRef.value) battleRef.value.scrollTop = battleRef.value.scrollHeight }, 50)
}

function pushTimeline(role: string, round: number, content: string) {
  const summary = content.slice(0, 80).replace(/\n/g, ' ').trim()
  projectStore.timeline.push({
    id: crypto.randomUUID(), role, round,
    speaker: roleName(role), summary, content,
    score: role === 'critic' ? parseScore(content) : null,
  })
  scheduleScroll()
}

// ── Prompt 构建（作为 user 消息，不覆盖 agent 自身的 SOUL.md 人设）────────
const PASS = 90
const MIN_ARCHITECT = 500
const MIN_CRITIC = 100

function buildSeedPrompt(seed: string) {
  const outline = projectStore.outline
  const genre = outline?.genre || ''
  const tone = outline?.tone || ''
  const themes = outline?.themes?.join('、') || ''
  const targetChapters = outline?.target_chapters || 100
  const powerSystem = outline?.power_system || ''

  // ★ 注入手动设定的设定文件
  const settingsText = projectStore.getSettingFilesText()
  const settingsBlock = settingsText ? `\n\n【★ 用户提供的设定文件（必须严格遵循，不得编造与之矛盾的内容）】\n${settingsText}\n` : ''
  const profileBlock = studioProfilePrompt.value ? `\n\n${studioProfilePrompt.value}\n` : ''
  const bibleBlock = studioBiblePrompt.value ? `\n\n【★ 设定圣经（严格遵守，不得推翻）】\n${studioBiblePrompt.value}\n` : ''

  return `用户灵感种子：${seed}${settingsBlock}${profileBlock}${bibleBlock}

项目元数据：
- 题材：${genre}
- 基调：${tone}
- 标签：${themes}
- 目标总章节数：${targetChapters} 章
- 金手指/能力体系：${powerSystem}

请根据上述灵感和设定，直接输出完整的网文大纲（番茄小说风格）。要求：
- 发散思维，充分延伸灵感
- 如果有设定文件，必须严格遵循其中的世界观/人物/主线/物品等设定，不得矛盾
- 必须包含主角的金手指/系统/特殊能力，以及升级/打脸节奏
- 按"卷/幕"组织，每卷下面列出具体章节规划（每章有标题、剧情摘要、章末钩子、爽点设计）
- 前3章必须出现核心冲突或金手指觉醒，前10章必须出现第一次小高潮
- 角色设定丰满，每个角色有独立的内在矛盾和弧光
- 不要询问，不要确认，直接输出完整大纲`
}

function parseOutline(text: string) {
  // 提取标题（支持多种格式）
  const titleMatch = text.match(/#\s*(.+?)\s*[\n\r]/) || text.match(/【标题[：:]([^】]+)】/) || text.match(/^(.+?)\n/)
  const title = titleMatch ? titleMatch[1].trim() : '未命名剧本'

  // 提取前提/主题（支持多种格式）
  let premise = projectStore.currentSeedPrompt
  const premiseMatch = text.match(/【前提[：:]([^】]+)】/) || text.match(/(?:核心前提|故事前提|前提)[：:]\s*([^\n]+)/)
  if (premiseMatch) premise = premiseMatch[1].trim()

  // 提取世界观设定
  let worldBuilding = ''
  const worldMatch = text.match(/世界观[设定]*[：:]?\s*([\s\S]*?)(?=角色|第[一二三四五六七八九十]|幕|卷|$)/)
  if (worldMatch) worldBuilding = worldMatch[1].trim()

  // 提取角色设定
  const characters: Array<{name: string; profile: string}> = []
  const charSection = text.match(/角色[设定]*[：:]?\s*([\s\S]*?)(?=第[一二三四五六七八九十]|幕|卷|剧情|$)/)
  if (charSection) {
    const charText = charSection[1]
    const charMatches = charText.matchAll(/[【\[]?([^【\]\n：:]+)[】\]]?[：:]\s*([^\n]+)/g)
    for (const match of charMatches) {
      characters.push({ name: match[1].trim(), profile: match[2].trim() })
    }
    if (characters.length === 0) {
      const lines = charText.split('\n').filter(l => l.trim())
      for (const line of lines) {
        const parts = line.split(/[：:]/)
        if (parts.length >= 2) {
          characters.push({ name: parts[0].trim(), profile: parts.slice(1).join('：').trim() })
        }
      }
    }
  }

  // 提取幕次/卷次，并解析每卷下的章节
  const acts: any[] = []
  const actMarkers = text.matchAll(/第[一二三四五六七八九十]+[幕卷]/g)
  const actPositions: number[] = []
  for (const m of actMarkers) actPositions.push(m.index!)
  if (actPositions.length > 0) {
    for (let i = 0; i < actPositions.length && i < 10; i++) {
      const start = actPositions[i]
      const end = actPositions[i + 1] ?? text.length
      const blk = text.slice(start, end).trim()
      // 卷标题：第X幕/卷 + 标题
      const titleMatch = blk.match(/第[一二三四五六七八九十]+[幕卷][：:]?\s*(.+?)(?:\n|$)/)
      const actTitle = titleMatch ? titleMatch[1].trim() : `第${i + 1}卷`
      const detail = blk.replace(/^[^\n]*\n?/, '').trim()
      const summary = detail.slice(0, 200) || '（待补充）'
      const chapters = parseChaptersFromBlock(detail)
      acts.push({
        title: actTitle,
        summary: summary || '（待补充）',
        detail: detail || '（待补充）',
        chapters,
        scenes: [],
        characters: []
      })
    }
  }

  // 兜底：如果没有卷/幕结构，尝试把全文当单卷，按章解析
  if (acts.length === 0) {
    const chapters = parseChaptersFromBlock(text)
    acts.push({
      title: '第一卷',
      summary: text.slice(0, 200),
      detail: text,
      chapters,
      scenes: [],
      characters: []
    })
  }

  return {
    title,
    premise,
    worldBuilding,
    characters,
    acts
  }
}

function parseChaptersFromBlock(block: string): Array<{number: number; title: string; summary: string; hook: string; cool_point: string}> {
  const chapters: any[] = []
  // 匹配 "第1章"、"第一章"、"1. " 等格式
  const chapterPattern = /(?:第[一二三四五六七八九十百千万]+章|第\d+章|\d+[、.．]\s+)/g
  const markers = Array.from(block.matchAll(chapterPattern))
  if (markers.length === 0) return chapters

  for (let i = 0; i < markers.length; i++) {
    const start = markers[i].index!
    const end = markers[i + 1]?.index ?? block.length
    const chunk = block.slice(start, end).trim()
    const headerMatch = chunk.match(/(?:第[一二三四五六七八九十百千万]+章|第\d+章|\d+)[、.．]?\s*(.+?)(?:\n|$)/)
    const rawTitle = headerMatch ? headerMatch[1].trim() : `第${i + 1}章`
    const body = chunk.replace(/^[^\n]*\n?/, '').trim()

    // 从正文中提取 hook/cool_point 标记
    const hookMatch = body.match(/(?:章末钩子|钩子|悬念)[：:]\s*([^\n]+)/)
    const coolMatch = body.match(/(?:爽点|本章爽点|爽点设计)[：:]\s*([^\n]+)/)
    const summary = body
      .replace(/(?:章末钩子|钩子|悬念)[：:]\s*[^\n]+/g, '')
      .replace(/(?:爽点|本章爽点|爽点设计)[：:]\s*[^\n]+/g, '')
      .slice(0, 300)
      .trim()

    chapters.push({
      number: i + 1,
      title: rawTitle,
      summary: summary || body.slice(0, 300),
      hook: hookMatch ? hookMatch[1].trim() : '',
      cool_point: coolMatch ? coolMatch[1].trim() : ''
    })
  }
  return chapters
}

function parseAuditorVerdict(text: string): 'retry' | 'pass' | 'abort' {
  // 严格匹配【判定：PASS/RETRY/ABORT】格式
  const pass = text.match(/【判定[：:]\s*PASS】/)
  const retry = text.match(/【判定[：:]\s*RETRY/)
  const abort = text.match(/【判定[：:]\s*ABORT】/)
  if (abort) return 'abort'
  if (retry) return 'retry'
  if (pass) return 'pass'
  // 兜底模糊匹配（临时）
  const t = text.replace(/\s/g, '').toLowerCase()
  if (t.includes('abort')) return 'abort'
  if (t.includes('retry')) return 'retry'
  return 'retry'
}

function parseRetryTarget(text: string): string {
  // 严格匹配 RETRY_CRITIC / RETRY_ARCHITECT
  const critic = text.match(/【判定[：:]\s*RETRY_CRITIC】/)
  const architect = text.match(/【判定[：:]\s*RETRY_ARCHITECT】/)
  if (critic) return '审稿'
  if (architect) return '编剧'
  const t = text.replace(/\s/g, '').toLowerCase()
  if (t.includes('critic') || t.includes('审稿')) return '审稿'
  if (t.includes('architect') || t.includes('编剧')) return '编剧'
  return '编剧'
}

function handleError(msg: string) {
  pushTimeline('system', currentRound.value, '⚠️ 错误：' + msg)
  hasError.value = true
  errorMessage.value = msg
  isPending.value = false
  projectStore.setProcessing(false, '')
}

// ── 流式调用 ──────────────────────────────────────────────────
async function callAgent(role: string, userPrompt: string, extraMessages: Array<{ role: string; content: string }>, timeoutMs: number, maxTokens?: number): Promise<{ content: string; usage?: any }> {
  hasError.value = false
  errorMessage.value = ''
  streamingRole.value = role
  projectStore.streamingRole = role
  streamingContent.value = ''
  // 不传 system，让 Gateway 自动加载 agent 的 SOUL.md 人设
  // prompt 作为 user 消息发送
  const messages = [{ role: 'user' as const, content: userPrompt }, ...extraMessages]
  const result = await invokeStream(role, { system: '', messages, temperature: 0.7, maxTokens: maxTokens ?? 16000 }, timeoutMs, agentWorkspace(role))
  streamingRole.value = ''
  projectStore.streamingRole = ''
  if (result.usage) projectStore.addApiUsage(result.usage)
  if (!result.success) throw new Error(result.error || '流式调用失败')
  return { content: result.content, usage: result.usage }
}

// ── 核心流程 ──────────────────────────────────────────────────
// ── 开始对抗（保留 battleLog / timeline / allRounds）─────────────
async function startAdversarial() {
  const seed = projectStore.currentSeedPrompt.trim()
  if (!seed) return
  // ★ 全新开始前先清空 allRounds/timeline，避免旧数据残留导致 startRound 计算错误
  projectStore.allRounds = []
  projectStore.timeline = []
  projectStore.scriptRound = 0
  projectStore.scriptScore = 0
  projectStore.generatedScript = { title: '', premise: '', acts: [] }
  projectStore.architectContent = ''
  projectStore.lastCriticContent = ''
  projectStore.lastAuditorContent = ''
  architectContent.value = ''
  lastCriticContent.value = ''
  lastAuditorContent.value = ''
  architectRound.value = 0
  lastCriticRound.value = 0
  lastCriticScore.value = 0
  currentRound.value = 0
  expandedId.value = null
  streamingContent.value = ''
  streamingSpeaker.value = ''
  splitSizes.value[0] = 55
  lastRoundPassed.value = null
  isPending.value = true
  hasError.value = false
  errorMessage.value = ''
  // ★ 直连 MiniMax API 后不再需要清理 session
  projectStore.setProcessing(true, '开始对抗...')
  await runFullRoundWithSeed(seed)
}

// 断点续跑
// 完整一轮对抗流程（while循环驱动，持续到critScore >= 90或abort）
async function runFullRoundWithSeed(seed: string, startRound = 1, resumeArchVersion = '', resumeCriticHistory: string[] = []) {
  let round = startRound
  let archContent = ''
  let archCurrentVersion = resumeArchVersion // 用于下一轮
  const criticHistory: string[] = [...resumeCriticHistory]

  while (true) {
    // ★ 轮数先使用后递增（避免循环开头 round++ 导致第一轮就跳到 startRound+1）
    currentRound.value = round
    isPending.value = true
    hasError.value = false
    lastRoundPassed.value = null  // 重置Badge，每轮开始时消失
    architectRound.value = round
    lastCriticRound.value = round
    projectStore.scriptRound = round

    // ── 编剧阶段（带重试）─────────────────────────────
    projectStore.setProcessing(true, `第${round}轮：编剧撰写中...`)
    let thisArchContent = ''
    const MAX_ARCH_RETRIES = 50
    let archRetries = 0
    while (archRetries < MAX_ARCH_RETRIES) {
      try {
        if (projectStore.allRounds.length === 0) {
          thisArchContent = (await callAgent('architect', buildSeedPrompt(seed), [], 600_000)).content
        } else {
          const outlineMeta: OutlineMeta = {
            genre: projectStore.outline?.genre,
            tone: projectStore.outline?.tone,
            targetChapters: projectStore.outline?.target_chapters,
            profileBlock: studioProfilePrompt.value
          }
          thisArchContent = (await callAgent('architect', buildArchitectPrompt(seed, archCurrentVersion, criticHistory, outlineMeta), [], 600_000)).content
        }
        archContent = thisArchContent
        archCurrentVersion = thisArchContent
        architectContent.value = archContent
        projectStore.setArchitectContent(archContent)
        pushTimeline('architect', round, archContent)
        break
      } catch (e: any) {
        archRetries++
        const errMsg = e.message || String(e)
        console.error(`[编剧失败] 第${archRetries}/${MAX_ARCH_RETRIES}次尝试:`, errMsg)
        if (archRetries >= MAX_ARCH_RETRIES) {
          handleError('编剧失败（已重试50次）：' + errMsg)
          return
        }
        pushTimeline('system', round, `⚠️ 编剧流错误，${archRetries}秒后重试...`)
        await new Promise(r => setTimeout(r, archRetries * 2000))
      }
    }

    // ── 审稿阶段（带重试）─────────────────────────────
    projectStore.setProcessing(true, `第${round}轮：审稿审核中...`)
    let critContent = ''
    let critScore = 0
    const MAX_CRITIC_RETRIES = 50
    let criticRetries = 0
    while (criticRetries < MAX_CRITIC_RETRIES) {
      try {
        critContent = (await callAgent('critic', buildCriticPrompt(archContent, round), [], 300_000)).content
        criticHistory.push(critContent)
        lastCriticContent.value = critContent
        projectStore.setLastCriticContent(critContent)
        pushTimeline('critic', round, critContent)
        critScore = parseScore(critContent)
        lastCriticScore.value = critScore
        break // 成功，跳出重试循环
      } catch (e: any) {
        criticRetries++
        const errMsg = e.message || String(e)
        console.error(`[审稿失败] 第${criticRetries}/${MAX_CRITIC_RETRIES}次尝试:`, errMsg)
        if (criticRetries >= MAX_CRITIC_RETRIES) {
          handleError('审稿失败（已重试50次）：' + errMsg)
          return
        }
        // 等待后重试
        pushTimeline('system', round, `⚠️ 审稿流错误，${criticRetries}秒后重试...`)
        await new Promise(r => setTimeout(r, criticRetries * 2000))
      }
    }

    // ── 监制阶段（带重试）─────────────────────────────
    projectStore.setProcessing(true, `第${round}轮：监制判定中...`)
    let auditorContent = ''
    const MAX_AUDITOR_RETRIES = 50
    let auditorRetries = 0
    while (auditorRetries < MAX_AUDITOR_RETRIES) {
      try {
        const allRounds: RoundRecord[] = projectStore.allRounds.map((r: any) => ({
          round: r.round,
          score: r.score,
          auditorVerdict: r.auditorVerdict
        }))
        auditorContent = (await callAgent('auditor', buildAuditorPrompt(round, seed, archContent, critContent, critScore, allRounds), [], 300_000)).content
        lastAuditorContent.value = auditorContent
        projectStore.setLastAuditorContent(auditorContent)
        pushTimeline('auditor', round, auditorContent)
        break
      } catch (e: any) {
        auditorRetries++
        const errMsg = e.message || String(e)
        console.error(`[监制失败] 第${auditorRetries}/${MAX_AUDITOR_RETRIES}次尝试:`, errMsg)
        if (auditorRetries >= MAX_AUDITOR_RETRIES) {
          handleError('监制失败（已重试50次）：' + errMsg)
          return
        }
        pushTimeline('system', round, `⚠️ 监制流错误，${auditorRetries}秒后重试...`)
        await new Promise(r => setTimeout(r, auditorRetries * 2000))
      }
    }

    const verdict = parseAuditorVerdict(auditorContent)
    const retryTarget = verdict === 'retry' ? parseRetryTarget(auditorContent) : undefined
    projectStore.allRounds.push({
      round, architectContent: archContent,
      architectOk: archContent.length >= MIN_ARCHITECT,
      criticContent: critContent,
      criticOk: critScore >= 60,
      score: critScore, auditorContent, auditorVerdict: verdict, retryReason: retryTarget,
    })

    // ── 判定：Badge用critScore，循环继续也只看critScore ──────────────
    lastRoundPassed.value = critScore >= PASS

    // abort → 直接终止（不再限制轮数，无限对抗直到90分）
    if (verdict === 'abort') {
      projectStore.scriptScore = critScore
      projectStore.setProcessing(false, '流程终止，人工介入')
      pushTimeline('system', round, '✖ abort，当前得分：' + critScore)
      isPending.value = false; return
    }

    // critScore ≥ 90 → 通过，停止循环
    if (critScore >= PASS) {
      projectStore.scriptScore = critScore
      projectStore.setProcessing(false, '已通过！')
      pushTimeline('system', round, '✓ 第' + round + '轮对抗通过！得分：' + critScore)
      projectStore.setGeneratedScript(parseOutline(archContent))
      isPending.value = false; return
    }

    // critScore < 90 → 未通过，继续第二轮
    projectStore.scriptScore = critScore  // 更新分数条显示当前分数
    pushTimeline('system', round, `↻ 第${round}轮（${critScore}分）未通过，进入第${round + 1}轮`)

    // ★ 轮数在循环末尾递增（与开头呼应，每轮先使用后递增）
    round++
  }
}

// ── 完整剧本输出 + 监制审查 ──────────────────────────
function buildFullScriptPrompt(seed: string, currentOutline: string) {
  const outline = projectStore.outline
  const genre = outline?.genre || ''
  const tone = outline?.tone || ''
  const targetChapters = outline?.target_chapters || 100

  // ★ 注入手动设定的设定文件
  const settingsText = projectStore.getSettingFilesText()
  const settingsBlock = settingsText ? `\n\n【★ 用户提供的设定文件（必须严格遵循）】\n${settingsText}\n` : ''
  const profileBlock = studioProfilePrompt.value ? `\n\n${studioProfilePrompt.value}\n` : ''
  const bibleBlock = studioBiblePrompt.value ? `\n\n【★ 设定圣经（严格遵守，不得推翻）】\n${studioBiblePrompt.value}\n` : ''

  return `原始灵感种子：${seed}${settingsBlock}${profileBlock}${bibleBlock}

项目元数据：
- 题材：${genre}
- 基调：${tone}
- 目标总章节数：${targetChapters} 章

以下是经过多轮审稿修改后的网文大纲（可能因修改过程导致部分内容被精简）：

${currentOutline}

请基于上述大纲，重新输出一份【完整的、独立可读的】网文大纲（番茄小说风格）。要求：

1. **不得省略任何内容**：每个角色的完整设定、每卷的详细情节、世界观设定、金手指/能力体系，必须以完整文字呈现
2. **不得精简或概括**：如果原大纲中某个角色有5行设定，你必须写出不少于5行的设定，不能压缩为1行
3. **章节式结构**：必须按"卷→章"组织，每卷下列出具体章节，每章包含：标题、剧情摘要、章末钩子、爽点设计
4. **番茄风格**：快节奏、强情绪、口语化、强代入感，主角目标清晰，反派欠揍，打脸及时
5. **保留所有细节**：审稿过程中未被提及的设定不代表可以删除，它们必须完整保留
6. **设定文件遵循**：如果提供了设定文件，大纲中必须严格遵循其中的世界观/人物/主线/物品等设定

输出格式：直接输出完整网文大纲，无需任何前言或说明。`
}

function buildFullScriptAuditPrompt(fullScript: string, originalOutline: string) {
  return `【完整网文大纲审查任务】

以下是编剧刚刚输出的"完整网文大纲"（${fullScript.length}字）：

${fullScript}

以下是之前的网文大纲作为参照（${originalOutline.length}字）：

${originalOutline}

请审查这份"完整网文大纲"是否真的完整：

1. **角色设定完整性**：每个角色的设定是否完整？是否有角色只有名字没有设定？
2. **金手指/能力体系完整性**：主角的金手指来源、限制、升级路径是否清晰完整？
3. **世界观完整性**：世界观设定是否完整？是否有缺失的设定？
4. **剧情完整性**：是否按"卷→章"组织？每卷/每章是否有详细内容？是否有章只有标题没有内容？
5. **番茄风格**：节奏是否够快？情绪是否强烈？是否有足够的爽点和钩子？
6. **细节保留度**：与参照版对比，是否有重要设定或情节在"完整版"中反而丢失了？
7. **字数对比**：完整版字数不应明显少于参照版

输出格式（末尾必须包含判定）：
【判定：完整】（无省略，可直接使用）
【判定：不完整】（存在省略或精简，需重新输出）
【缺失内容：XXX】（列出具体缺失的部分）`
}

async function generateFullScript() {
  if (projectStore.scriptScore < 90) return
  isGeneratingFullScript.value = true
  projectStore.setFullScriptApproved(false)
  hasError.value = false

  const seed = projectStore.currentSeedPrompt
  const currentOutline = projectStore.architectContent || architectContent.value

  // 清除编剧session，确保独立输出（不受对抗历史影响）
  // clearSession removed (direct MiniMax API)


  projectStore.setProcessing(true, '编剧正在输出完整剧本...')
  pushTimeline('system', currentRound.value, '📜 开始输出完整剧本（新会话，不受对抗历史影响）')

  try {
    // 1. 编剧输出完整剧本
    const prompt = buildFullScriptPrompt(seed, currentOutline)
    console.log(`[generateFullScript] prompt长度=${prompt.length} seed长度=${seed.length} outline长度=${currentOutline.length}`)
    const result = await callAgent('architect', prompt, [], 600_000, 32000)
    const resultContent = result.content
    console.log(`[generateFullScript] result长度=${resultContent.length}`)
    fullScriptContent.value = resultContent
    architectContent.value = resultContent
    projectStore.setArchitectContent(resultContent)
    // ★ 重新解析完整剧本，更新 title/premise/acts（fix: 标题显示旧版内容）
    projectStore.setGeneratedScript(parseOutline(resultContent))
    pushTimeline('architect', currentRound.value, resultContent)

    // 2. 监制审查完整度
    projectStore.setProcessing(true, '监制审查完整剧本...')
    // clearSession removed (direct MiniMax API)

    const auditPrompt = buildFullScriptAuditPrompt(resultContent, currentOutline)
    const auditResult = await callAgent('auditor', auditPrompt, [], 300_000)
    const auditContent = auditResult.content
    lastAuditorContent.value = auditContent
    projectStore.setLastAuditorContent(auditContent)
    pushTimeline('auditor', currentRound.value, auditContent)

    // 3. 判定完整度
    const auditLower = auditContent.toLowerCase()
    if (auditLower.includes('完整') && !auditLower.includes('不完整')) {
      projectStore.setFullScriptApproved(true)
      projectStore.setProcessing(false, '完整剧本已通过审查')
      pushTimeline('system', currentRound.value, '✓ 完整剧本通过监制审查，可以进入演绎工厂')
    } else {
      projectStore.setFullScriptApproved(false)
      projectStore.setProcessing(false, '完整剧本审查未通过')
      pushTimeline('system', currentRound.value, '✖ 监制认为剧本仍有省略，可重新点击"输出完整剧本"')
    }
  } catch (e: any) {
    handleError('完整剧本生成失败：' + (e.message || e))
  } finally {
    isGeneratingFullScript.value = false
  }
}

// ── 操作 ──────────────────────────────────────────────────────
function resetUI() {
  projectStore.currentSeedPrompt = ''
  projectStore.battleLog = []
  isPending.value = false
  hasError.value = false
  errorMessage.value = ''
  projectStore.scriptRound = 0
  projectStore.scriptScore = 0
  projectStore.generatedScript = { title: '', premise: '', acts: [] }
  projectStore.architectContent = ''
  projectStore.lastCriticContent = ''
  projectStore.lastAuditorContent = ''
  architectContent.value = ''
  lastCriticContent.value = ''
  lastAuditorContent.value = ''
  architectRound.value = 0
  lastCriticRound.value = 0
  lastCriticScore.value = 0
  currentRound.value = 0
  projectStore.timeline = []
  projectStore.allRounds = []
  expandedId.value = null
  streamingContent.value = ''
  streamingSpeaker.value = ''
  splitSizes.value[0] = 55
  lastRoundPassed.value = null
  fullScriptContent.value = ''
  projectStore.setFullScriptApproved(false)
  isGeneratingFullScript.value = false
  projectStore.setProcessing(false, '')
  projectStore.streamingRole = ''
  projectStore.streamingTaskId = ''
}

async function applyScript() {
  // 使用完整剧本版本（如果已生成），否则用当前版本
  const scriptToUse = fullScriptContent.value || projectStore.architectContent || architectContent.value
  const outline = projectStore.outline
  const script = projectStore.generatedScript

  // 更新 projectStore.outline，保留 genre/tone/themes/power_system 等元数据
  projectStore.updateOutline({
    title: script.title || outline?.title || '',
    premise: script.premise || outline?.premise || '',
    acts: script.acts.map((a: any, i: number) => ({
      id: String(i + 1),
      number: i + 1,
      title: a.title,
      summary: a.summary,
      detail: a.detail || '',
      chapters: a.chapters || [],
      scenes: []
    })),
  })

  try {
    await writeSharedFile(
      'outline_for_production.json',
      JSON.stringify({
        title: script.title || outline?.title || '',
        genre: outline?.genre || '',
        tone: outline?.tone || '',
        themes: outline?.themes || [],
        premise: script.premise || outline?.premise || '',
        power_system: outline?.power_system || '',
        target_chapters: outline?.target_chapters || 100,
        acts: script.acts,
        architectRawContent: scriptToUse,
        appliedAt: new Date().toISOString(),
      })
    )
  } catch (e) { console.error('[applyScript] 保存大纲失败:', e) }
  projectStore.completePhase('script')
  // ★ 绕过演绎工厂，直接进出版工厂按章生成正文
  router.push('/publishing')
}

function copyOutline() {
  const s = projectStore.generatedScript
  const acts = (s.acts || []).map((a: any) => a.title + ': ' + a.summary).join('\n')
  navigator.clipboard.writeText(s.title + '\n' + s.premise + '\n\n' + acts).catch(() => {})
}

// ── 挂载：恢复状态 ─────────────────────────────────────────────
onMounted(async () => {
  // ★ 直连 MiniMax API 后不再需要重启 agents
  await projectStore.loadFromFile()
  await loadStudioProjectProfile()
  await loadStudioBible()
  rebuildTimelineFromStore()
  // 恢复 isPending 状态（路由切换后，不会误触按钮）
  if (projectStore.workflow.isProcessing) {
    isPending.value = true
  }
  // 如果正在流式输出，恢复 streamingRole
  if (projectStore.streamingRole) {
    streamingRole.value = projectStore.streamingRole
  }
})

async function loadStudioProjectProfile() {
  try {
    const raw = await readSharedFile('studio_project_profile.json')
    if (raw && raw.trim() && raw.trim() !== '{}') {
      studioProjectProfile.value = { ...createDefaultStudioProjectProfile(), ...JSON.parse(raw) }
      studioProfileStatus.value = '已注入创作中台画像'
      return
    }
  } catch {
    // 首次使用时没有画像文件是正常状态。
  }
  studioProjectProfile.value = null
  studioProfileStatus.value = '未发现创作中台画像'
}

async function loadStudioBible() {
  try {
    const raw = await readSharedFile('studio_bible.json')
    if (raw && raw.trim() && raw.trim() !== '{}') {
      studioBible.value = normalizeStudioBible(JSON.parse(raw))
      return
    }
  } catch { /* 未创建设定圣经是正常状态 */ }
  studioBible.value = null
}

// ★ keep-alive 已保持组件状态，路由切换不会中断流式输出，不再需要路由守卫

// ★ 组件卸载时也保持状态（不清空），因为 store 已持久化
onUnmounted(() => {
  // 不在这里清空任何状态，让 store 的持久化来保持状态一致性
})

function rebuildTimelineFromStore() {
  if (projectStore.timeline.length === 0) return
  const last = projectStore.timeline[projectStore.timeline.length - 1]
  if (last) {
    currentRound.value = last.round || 0
    architectRound.value = last.round || 0
    lastCriticRound.value = last.round || 0
    lastCriticScore.value = last.score || 0
    architectContent.value = projectStore.architectContent
    lastCriticContent.value = projectStore.lastCriticContent
    lastAuditorContent.value = projectStore.lastAuditorContent
  }
}
</script>

<style scoped>
.adversarial-factory { flex: 1; display: flex; flex-direction: column; min-height: 0; background: var(--bg); position: relative; }
.factory-header { flex-shrink: 0; }
.factory-header h2 { margin: 0 0 4px; font-size: 18px; }
.subtitle { margin: 0; font-size: 13px; color: var(--text-secondary); font-family: inherit; }

/* ★ 设定文件导入区 */
.settings-import-area { flex-shrink: 0; border: 1px solid var(--border, #333); border-radius: 6px; margin: 4px 0; background: var(--panel-bg, #1a1a1a); overflow: hidden; }
.settings-header { display: flex; justify-content: space-between; align-items: center; padding: 6px 12px; cursor: pointer; user-select: none; }
.settings-title { font-size: 13px; font-weight: 600; }
.settings-count { display: inline-block; background: var(--accent); color: var(--paper, #f6f1e6); border-radius: var(--radius); padding: 0 6px; font-size: 11px; margin-left: 6px; }
.settings-toggle { font-size: 12px; color: var(--text-secondary); }
.settings-body { padding: 8px 12px; }
.settings-list { display: flex; flex-direction: column; gap: 8px; }
.setting-item { border: 1px solid var(--border, #333); border-radius: 4px; padding: 6px; background: var(--bg2, #222); }
.setting-item-header { display: flex; gap: 6px; align-items: center; margin-bottom: 4px; }
.setting-label-input { flex: 1; background: transparent; border: 1px solid var(--border, #444); border-radius: 3px; padding: 2px 6px; color: var(--text, #eee); font-size: 12px; }
.setting-label-input:focus { outline: none; border-color: var(--accent, #4a9); }
.setting-remove-btn { background: transparent; border: none; color: var(--danger, #e55); cursor: pointer; font-size: 14px; padding: 2px 6px; }
.setting-remove-btn:hover { opacity: 0.8; }
.setting-content-input { width: 100%; background: transparent; border: 1px solid var(--border, #444); border-radius: 3px; padding: 4px 6px; color: var(--text, #eee); font-size: 12px; resize: vertical; min-height: 60px; font-family: inherit; }
.setting-content-input:focus { outline: none; border-color: var(--accent, #4a9); }
.settings-actions { display: flex; gap: 8px; margin-top: 8px; }
.btn-add-setting { background: var(--bg2, #2a2a2a); border: 1px solid var(--border, #444); color: var(--text, #eee); padding: 4px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; }
.btn-add-setting:hover { border-color: var(--accent, #4a9); }
.btn-upload-setting { background: var(--bg2, #2a2a2a); border: 1px solid var(--border, #444); color: var(--text, #eee); padding: 4px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; }
.btn-upload-setting:hover { border-color: var(--accent, #4a9); }
.slide-enter-active, .slide-leave-active { transition: all 0.2s ease; overflow: hidden; }
.slide-enter-from, .slide-leave-to { max-height: 0; opacity: 0; }
.slide-enter-to, .slide-leave-from { max-height: 600px; opacity: 1; }

.seed-area { flex-shrink: 0; background: var(--bg-secondary); border: 1px solid var(--border); padding: 12px; }
.seed-input { width: 100%; height: 80px; border: 1px solid var(--border-strong); padding: 8px; font-size: 14px; resize: none; box-sizing: border-box; font-family: inherit; background: var(--bg-tertiary); color: var(--text); }
.seed-input:focus { outline: none; border-color: var(--accent); }
.seed-meta { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; }
.meta-hint { font-size: 12px; color: var(--text-muted); }
.seed-actions { display: flex; gap: 8px; align-items: center; }
.btn-reset { padding: 6px 14px; border: 1px solid var(--border-strong); background: var(--bg-tertiary); color: var(--text); cursor: pointer; font-size: 13px; }
.btn-reset:hover { background: var(--surface); }
.btn-start { padding: 6px 16px; border: none; background: var(--accent); color: var(--paper, #f6f1e6); cursor: pointer; font-size: 13px; font-weight: 500; font-family: var(--font-serif); letter-spacing: 0.05em; border-radius: var(--radius); }
.btn-start:hover:not(:disabled) { background: var(--accent-hover); }
.btn-start:disabled { opacity: 0.4; cursor: not-allowed; transform: none; }

.factory-layout { flex: 1; display: flex; align-items: stretch; overflow: hidden; }

.battle-panel { display: flex; flex-direction: column; background: var(--bg-secondary); border: 1px solid var(--border); min-width: 0; overflow: hidden; }
.battle-log { flex: 1; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 6px; min-height: 0; scrollbar-width: thin; scrollbar-color: var(--border) transparent; }
.battle-log::-webkit-scrollbar { width: 4px; }
.battle-log::-webkit-scrollbar-thumb { background: var(--border-strong); border-radius: 2px; }

.timeline-item { border: 1px solid var(--border); background: var(--bg-tertiary); cursor: pointer; user-select: none; transition: border-color 0.15s; }
.timeline-item:hover { border-color: var(--border-strong); }
.tl-architect { border-left: 3px solid #f59e0b; }
.tl-critic { border-left: 3px solid #60a5fa; }
.tl-auditor { border-left: 3px solid #a78bfa; }
.tl-system { border-left: 3px solid var(--text-muted); border-style: dashed; opacity: 0.85; }
.tl-active { border-left: 3px solid var(--accent); }

/* 断点续跑对话框 */
.resume-dialog {
  position: absolute; inset: 0; background: rgba(0,0,0,0.6); display: flex;
  align-items: center; justify-content: center; z-index: 100;
}
.resume-dialog-inner {
  background: var(--surface); border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg); padding: 28px 32px; max-width: 420px; text-align: center;
  box-shadow: 0 1px 0 var(--border);
}
.resume-dialog-inner p { margin: 0 0 10px; font-size: 15px; color: var(--text); }
.resume-hint { font-size: 13px; color: var(--text-secondary) !important; }
.resume-actions { display: flex; gap: 10px; justify-content: center; margin-top: 18px; }
.btn-resume {
  padding: 8px 24px; border: none; border-radius: var(--radius);
  background: var(--accent);
  color: var(--paper, #f6f1e6); cursor: pointer; font-size: 14px; font-weight: 500;
  font-family: var(--font-serif); letter-spacing: 0.08em;
}
.btn-resume:hover { background: var(--accent-hover); }
.tl-header { padding: 5px 8px; display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; flex-wrap: wrap; }
.tl-icon { font-size: 11px; }
.tl-role { color: var(--text); flex-shrink: 0; }
.tl-round { font-size: 10px; background: var(--bg-secondary); padding: 1px 5px; border-radius: var(--radius); color: var(--text-muted); }
.tl-score { font-size: 11px; font-weight: 700; padding: 1px 5px; border-radius: 6px; }
.tl-caret { font-size: 9px; color: var(--text-muted); margin-left: auto; }
.streaming-indicator { font-size: 10px; color: var(--accent); font-style: italic; }
.tl-summary { padding: 0 8px 6px; font-size: 12px; color: var(--text-secondary); line-height: 1.4; word-break: break-word; }
.tl-summary.typing { font-style: italic; }
.tl-body { padding: 6px 8px 8px; font-size: 12px; color: var(--text); line-height: 1.5; white-space: pre-wrap; word-break: break-word; border-top: 1px solid var(--border); background: var(--bg); max-height: 200px; overflow-y: auto; }
.empty-hint { color: var(--text-muted); font-size: 13px; text-align: center; padding: 32px 0; }

.score-strip { flex-shrink: 0; padding: 8px 14px; border-top: 1px solid var(--border); background: var(--bg-tertiary); display: flex; align-items: center; gap: 10px; }
.score-strip-bar-wrap { flex: 1; height: 6px; background: var(--border); overflow: hidden; border-radius: 3px; }
.score-strip-bar { height: 100%; transition: width 0.5s ease; border-radius: 3px; }
.score-high.score-strip-bar { background: var(--success); }
.score-mid.score-strip-bar { background: var(--warning); }
.score-low.score-strip-bar { background: var(--danger); }
.score-strip-bar:not([class*="score-"]) { background: var(--border); }
.score-strip-info { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.score-num { font-size: 18px; font-weight: 700; }
.denom { font-size: 11px; color: var(--text-muted); margin-left: 1px; }
.score-high { color: var(--success); }
.score-mid { color: var(--warning); }
.score-low { color: var(--danger); }
.round-badge { background: var(--accent); color: var(--paper, #f6f1e6); padding: 2px 8px; font-size: 11px; border-radius: var(--radius); }

.outline-panel { display: flex; flex-direction: column; background: var(--bg-secondary); border: 1px solid var(--border); min-width: 0; overflow: hidden; }
.outline-split { flex: 1; display: flex; flex-direction: column; min-height: 0; overflow: hidden; position: relative; }
.split-section { display: flex; flex-direction: column; overflow: hidden; }
.architect-section { background: var(--bg-secondary); }
.critic-section { background: var(--bg-tertiary); }
.section-label { padding: 6px 12px; font-size: 11px; font-weight: 600; display: flex; align-items: center; gap: 6px; background: var(--bg-tertiary); border-bottom: 1px solid var(--border); flex-shrink: 0; }
.architect-section .section-label { background: rgba(245,158,11,0.08); border-bottom-color: rgba(245,158,11,0.15); color: #f59e0b; }
.critic-section .section-label { background: rgba(96,165,250,0.08); border-bottom-color: rgba(96,165,250,0.15); color: #60a5fa; }
.section-icon { font-size: 12px; }
.section-round { font-size: 10px; opacity: 0.7; background: var(--bg-secondary); padding: 1px 5px; border-radius: 6px; }
.section-badge { font-size: 10px; padding: 1px 5px; border-radius: 6px; }
.section-badge.status-pass { background: rgba(34,197,94,0.15); color: var(--success); }
.section-badge.status-fail { background: rgba(239,68,68,0.15); color: var(--danger); }
.critic-score { font-size: 11px; font-weight: 700; padding: 1px 5px; border-radius: 6px; margin-left: auto; }
.section-body { flex: 1; overflow-y: auto; padding: 10px; min-height: 0; display: flex; }
.section-raw { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.raw-text { font-family: inherit; font-size: 13px; line-height: 1.7; color: var(--text); white-space: pre-wrap; word-break: break-word; margin: 0; background: transparent; border: none; resize: none; width: 100%; flex: 1; min-height: 0; overflow-y: auto; }
.raw-text.streaming { color: var(--text-secondary); }
.split-handle { height: 8px; background: var(--border); cursor: row-resize; flex-shrink: 0; display: flex; align-items: center; justify-content: center; transition: background 0.15s; }
.split-handle:hover, .split-handle:active { background: var(--accent); opacity: 0.6; }
.split-handle::after { content: '⋮'; font-size: 10px; color: var(--text-muted); }

.right-panel { display: flex; flex-direction: column; min-width: 0; overflow: hidden; }
.right-section { display: flex; flex-direction: column; overflow: hidden; background: rgba(167,139,250,0.06); border: 1px solid rgba(167,139,250,0.2); margin: 0 0 8px; flex: 1; min-height: 0; }
.right-section .section-label { background: rgba(167,139,250,0.08); border-bottom-color: rgba(167,139,250,0.15); color: #a78bfa; }
.right-bottom { flex-shrink: 0; display: flex; flex-direction: column; gap: 8px; }
.right-status-bar { flex-shrink: 0; background: var(--bg-secondary); border: 1px solid var(--border); }
.right-action-bar { flex-shrink: 0; background: var(--bg-secondary); border: 1px solid var(--border); padding: 10px; display: flex; flex-direction: column; gap: 8px; }
.action-area { background: var(--bg-secondary); border: 1px solid var(--border); overflow: hidden; flex-shrink: 0; }
.action-buttons { display: flex; flex-direction: column; gap: 8px; padding: 10px; }
.history-hint { font-size: 11px; color: var(--text-muted); text-align: center; padding: 0 10px 8px; }
.error-box { background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.3); padding: 8px; font-size: 12px; color: var(--danger); margin: 0 10px 10px; }

.panel-header { padding: 10px 14px; border-bottom: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; flex-shrink: 0; background: var(--bg-tertiary); }
.panel-header h3 { margin: 0; font-size: 13px; font-weight: 600; color: var(--text); }
.btn-copy { padding: 2px 8px; border: 1px solid var(--border-strong); background: var(--bg-secondary); color: var(--text); cursor: pointer; font-size: 11px; }
.btn-copy:hover { background: var(--surface); }

.resize-handle { width: 8px; cursor: col-resize; flex-shrink: 0; background: transparent; margin: 0 2px; transition: background 0.15s; }
.resize-handle:hover { background: var(--accent); opacity: 0.5; }

.cursor-blink { animation: blink 1s step-end infinite; color: var(--accent); margin-left: 2px; }
@keyframes blink { 0%, 50% { opacity: 1; } 51%, 100% { opacity: 0; } }

.btn-apply { padding: 8px 14px; border: 1px solid var(--accent); background: var(--accent); color: white; cursor: pointer; font-size: 13px; width: 100%; }
.btn-apply:hover:not(:disabled) { opacity: 0.9; }
.btn-apply:disabled { opacity: 0.4; cursor: not-allowed; }
.btn-full-script { padding: 8px 14px; border: 1px solid rgba(245,158,11,0.6); background: rgba(245,158,11,0.15); color: #f59e0b; cursor: pointer; font-size: 13px; width: 100%; font-weight: 500; }
.btn-full-script:hover:not(:disabled) { background: rgba(245,158,11,0.25); }
.btn-full-script:disabled { opacity: 0.4; cursor: not-allowed; }

.streaming-hint-bar { padding: 6px 12px; font-size: 12px; font-weight: 600; background: rgba(99,102,241,0.1); color: var(--accent); border-bottom: 1px solid rgba(99,102,241,0.2); animation: fadeIn 0.3s ease; flex-shrink: 0; }
@keyframes fadeIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }

.verdict-badge { font-size: 13px; font-weight: 600; padding: 4px 10px; border-radius: 6px; text-align: center; }
.verdict-pass { background: rgba(34,197,94,0.15); color: var(--success); border: 1px solid rgba(34,197,94,0.3); }
.verdict-retry { background: rgba(251,191,36,0.15); color: var(--warning); border: 1px solid rgba(251,191,36,0.3); }
.verdict-abort { background: rgba(239,68,68,0.15); color: var(--danger); border: 1px solid rgba(239,68,68,0.3); }
.verdict-reason { font-size: 12px; color: var(--text-secondary); line-height: 1.5; margin-top: 4px; padding: 4px 6px; background: var(--bg-tertiary); border-radius: 4px; }
</style>
