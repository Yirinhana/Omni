<template>
  <div class="refinery-factory" ref="containerRef">
    <!-- ★ 控制台 ★ -->
    <div class="control-console">
      <div class="console-left">
        <button class="btn-console primary" @click="startRefinery" :disabled="isRefining || importedChapters.length === 0">
          开始精修
        </button>
        <button class="btn-console" @click="importFromPublishing('all')" :disabled="isRefining">
          读取当前书稿（全部）
        </button>
        <button class="btn-console" @click="importFromPublishing('single')" :disabled="isRefining || publishingChapters.length === 0">
          读取单章
        </button>
        <button class="btn-console danger" @click="resetRefinery" :disabled="isRefining">
          重置
        </button>
        <button class="btn-console btn-export-docx" @click="exportRefined('all')" :disabled="refinedChapters.length === 0">
          导出全部DOCX
        </button>
        <button class="btn-console btn-export-docx" @click="exportRefined('single')" :disabled="refinedChapters.length === 0">
          导出单章DOCX
        </button>
      </div>
      <div class="console-right">
        <span class="console-stat">{{ refineryStatus }}</span>
        <div class="coverage-bar-mini" style="margin-left:12px">
          <span class="coverage-label">进度</span>
          <div class="coverage-track">
            <div class="coverage-fill" :style="{ width: progressPercent + '%' }" :class="{ done: progressPercent >= 100 }"></div>
          </div>
          <span class="coverage-pct">{{ progressPercent }}%</span>
        </div>
      </div>
    </div>

    <!-- ★ 三栏布局 ★ -->
    <div class="factory-layout">
      <!-- 左栏：导入章节列表 + 规则配置 -->
      <div class="left-panel" :style="{ width: sizes[0] + '%' }">
        <div class="sub-panel" style="flex:0 0 auto">
          <div class="panel-header">
            <h3>导入章节</h3>
            <span class="panel-count">{{ importedChapters.length }} 章</span>
          </div>
          <div class="import-source-tabs">
            <button class="tab-btn" :class="{ active: importSource === 'publishing' }" @click="importSource='publishing'">当前书稿</button>
            <button class="tab-btn" :class="{ active: importSource === 'file' }" @click="importSource='file'">文件导入</button>
          </div>
        </div>
        <div class="sub-resize-handle" @mousedown="startResize($event, 0)"></div>
        <div class="sub-panel" style="flex:1;overflow-y:auto">
          <!-- 当前书稿章节列表 -->
          <div v-if="importSource === 'publishing'" class="chapter-list">
            <div v-if="publishingChapters.length === 0" class="empty-hint">
              暂无可读取章节，请先在出版工厂生成章节
            </div>
            <div v-for="ch in publishingChapters" :key="ch.index"
                 class="chapter-item" :class="{ selected: selectedImportChapter?.index === ch.index, refined: isChapterRefined(ch.index) }"
                 @click="selectImportChapter(ch)">
              <span class="ch-num">第{{ ch.index + 1 }}章</span>
              <span class="ch-title">{{ ch.title || '无标题' }}</span>
              <span v-if="isChapterRefined(ch.index)" class="refined-badge">已精修</span>
            </div>
          </div>
          <!-- 文件导入 -->
          <div v-if="importSource === 'file'" class="file-import-area">
            <input type="file" accept=".txt,.md,.docx" @change="handleFileImport" ref="fileInput" style="display:none" />
            <button class="btn-console" @click="triggerFileInput" style="width:100%">选择文件（TXT/MD/DOCX）</button>
            <div v-if="fileImportContent" class="file-preview" style="margin-top:8px;max-height:200px;overflow-y:auto;background:var(--bg-tertiary);padding:8px;border-radius:var(--radius);font-size:12px;white-space:pre-wrap">{{ fileImportContent.substring(0, 500) }}</div>
          </div>
        </div>

        <!-- 规则配置面板 -->
        <div class="sub-panel" style="flex:0 0 auto;border-top:1px solid var(--border)">
          <div class="panel-header">
            <h3>精修规则</h3>
            <button class="panel-action" @click="showRules = !showRules">{{ showRules ? '收起' : '展开' }}</button>
          </div>
          <div v-if="showRules" class="rules-panel">
            <label class="rule-item">
              <input type="checkbox" v-model="rules.sentenceClean" /> 句式黑名单清洗
            </label>
            <label class="rule-item">
              <input type="checkbox" v-model="rules.paragraphSplit" /> 段落拆分（AI长段→短段）
            </label>
            <label class="rule-item">
              <input type="checkbox" v-model="rules.llmRefine" /> AI精修（DeepSeek）
            </label>
            <label class="rule-item">
              <input type="checkbox" v-model="rules.qualityCheck" /> 质量检查（MiniMax）
            </label>
            <div class="rule-detail">
              <label>段落上限字数：<input type="number" v-model.number="rules.maxParagraphLen" min="50" max="300" style="width:60px" /> 字</label>
              <label>连接词密度阈值：<input type="number" v-model.number="rules.connectorThreshold" min="1" max="20" style="width:60px" /> 每千字</label>
            </div>
          </div>
        </div>
      </div>

      <div class="resize-handle" @mousedown="startResize($event, 0)"></div>

      <!-- 中栏：原文 + 精修后对照 -->
      <div class="center-panel" :style="{ width: sizes[1] + '%' }">
        <div class="sub-panel" style="flex:1;display:flex;flex-direction:column">
          <div class="panel-header">
            <h3>原文 vs 精修后</h3>
            <div class="view-toggle">
              <button :class="{ active: viewMode === 'side-by-side' }" @click="viewMode = 'side-by-side'">并排</button>
              <button :class="{ active: viewMode === 'diff' }" @click="viewMode = 'diff'">差异</button>
              <button v-if="currentRefinedChapter && selectedImportChapter" class="btn-full-diff" @click="openFullDiffModal">详细对比</button>
            </div>
          </div>
          <div v-if="currentRefinedChapter && selectedImportChapter" class="diff-summary">
            <span class="diff-badge removed">− {{ diffMaps.stats.removed }}</span>
            <span class="diff-badge added">+ {{ diffMaps.stats.added }}</span>
            <span class="diff-badge unchanged">= {{ diffMaps.stats.unchanged }}</span>
            <button v-if="currentRefinedChapter.previousRefinedContent" class="btn-rollback-mini" @click="rollbackRefined" title="回滚到上一版精修">↩ 回滚上版</button>
            <button v-if="currentRefinedChapter.refinedContent !== currentRefinedChapter.originalContent" class="btn-accept-mini" @click="acceptRefinedVersion" title="确认接受，作为下次精修的基版本">✓ 接受为基版</button>
          </div>
          <div class="compare-container" :class="viewMode">
            <!-- 原文 -->
            <div class="compare-pane original">
              <div class="pane-header">原文</div>
              <div class="pane-content" v-if="selectedImportChapter">
                <div v-for="(para, idx) in splitParagraphs(selectedImportChapter.content)" :key="'orig-'+idx"
                     class="paragraph" :class="{ changed: isOriginalParaChanged(para) }">
                  {{ para }}
                </div>
              </div>
              <div v-else class="pane-empty">请选择左侧章节</div>
            </div>
            <!-- 精修后 -->
            <div class="compare-pane refined">
              <div class="pane-header">精修后 <span v-if="currentRefinedChapter" class="refine-score">质量{{ currentRefinedChapter.score }}分</span></div>
              <div class="pane-content" v-if="currentRefinedChapter">
                <div v-for="(para, idx) in splitParagraphs(currentRefinedChapter.refinedContent)" :key="'ref-'+idx"
                     class="paragraph" :class="{ changed: isRefinedParaChanged(para) }">
                  {{ para }}
                </div>
              </div>
              <div v-else class="pane-empty">尚未精修</div>
            </div>
          </div>
        </div>
      </div>

      <div class="resize-handle" @mousedown="startResize($event, 1)"></div>

      <!-- 右栏：精修日志 + 质量报告 -->
      <div class="right-panel" :style="{ width: sizes[2] + '%' }">
        <!-- 精修日志 -->
        <div class="sub-panel" style="flex:1">
          <div class="panel-header">
            <h3>精修日志</h3>
          </div>
          <div class="refine-log">
            <div v-for="(log, idx) in refineLog" :key="idx" class="log-entry" :class="log.level">
              <span class="log-time">{{ log.time }}</span>
              <span class="log-msg">{{ log.message }}</span>
            </div>
            <div v-if="refineLog.length === 0" class="empty-hint">暂无日志</div>
          </div>
        </div>
        <div class="sub-resize-handle" @mousedown="startResize($event, 2)"></div>
        <!-- 质量报告 -->
        <div class="sub-panel" style="flex:1">
          <div class="panel-header">
            <h3>质量报告</h3>
          </div>
          <div class="quality-report">
            <div v-if="currentQualityReport" class="report-content">
              <div class="report-item"><span class="report-label">段落平均字数</span><span class="report-value" :class="scoreClass(currentQualityReport.avgParagraphLen)">{{ currentQualityReport.avgParagraphLen }}</span></div>
              <div class="report-item"><span class="report-label">"不是…而是"频率</span><span class="report-value" :class="scoreClass(currentQualityReport.notButCount)">{{ currentQualityReport.notButCount }}/万字</span></div>
              <div class="report-item"><span class="report-label">连接词密度</span><span class="report-value" :class="scoreClass(currentQualityReport.connectorDensity)">{{ currentQualityReport.connectorDensity }}/千字</span></div>
              <div class="report-item"><span class="report-label">句式重复率</span><span class="report-value" :class="scoreClass(currentQualityReport.sentenceRepeat)">{{ currentQualityReport.sentenceRepeat }}%</span></div>
              <div class="report-item"><span class="report-label">综合评分</span><span class="report-value score-final">{{ currentQualityReport.overallScore }}</span></div>
            </div>
            <div v-else class="empty-hint">暂无报告，精修后会自动生成</div>
          </div>
        </div>
      </div>
    </div>

    <SideStoryPanel />

    <!-- ★ 详细版本对比模态框（原文 vs 精修后） -->
    <ChapterDiffModal
      :open="showDiffModal"
      :chapter-title="currentRefinedChapter ? `第${currentRefinedChapter.index + 1}章 ${currentRefinedChapter.title}` : ''"
      :old-content="selectedImportChapter?.content ?? ''"
      :new-content="currentRefinedChapter?.refinedContent ?? ''"
      :old-timestamp="currentRefinedChapter?.previousRefinedAt"
      @close="showDiffModal = false"
      @rollback="rollbackRefined"
      @keep-new="acceptRefinedVersion"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useAgentStream } from '@/composables/useAgentStream'
import { readSharedFile, writeSharedFile } from '@/api/llm'
import { readSharedFile as ipcReadSharedFile } from '@/api/ipc'
import { diffProseByParagraph, summarizeDiff } from '@/utils/diff'
import {
  formatStudioBibleForPrompt,
  normalizeStudioBible,
  type StudioBible
} from '@/utils/novelStudioArchitecture'
import ChapterDiffModal from '@/components/ChapterDiffModal.vue'
import SideStoryPanel from './SideStoryPanel.vue'

// ── 类型定义 ──────────────────────────────────────────────────────────────────

interface RefinedChapter {
  index: number
  title: string
  originalContent: string
  refinedContent: string
  score: number
  report: QualityReport | null
  status: 'pending' | 'refining' | 'done' | 'error'
  log: RefineLogEntry[]
  // ★ 上一版精修结果（若用户重新精修，允许回滚）
  previousRefinedContent?: string
  previousRefinedAt?: string
}

interface QualityReport {
  avgParagraphLen: number
  notButCount: number
  connectorDensity: number
  sentenceRepeat: number
  overallScore: number
}

interface RefineLogEntry {
  time: string
  level: 'info' | 'warn' | 'error' | 'success'
  message: string
}

// ── 状态 ─────────────────────────────────────────────────────────────────────

const containerRef = ref<HTMLElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)

const importedChapters = ref<Array<{ index: number; title: string; content: string }>>([])
const publishingChapters = ref<Array<{ index: number; title: string; content: string }>>([])
const refinedChapters = ref<RefinedChapter[]>([])
const selectedImportChapter = ref<{ index: number; title: string; content: string } | null>(null)
const currentRefinedChapter = ref<RefinedChapter | null>(null)
const currentQualityReport = ref<QualityReport | null>(null)
const refineLog = ref<RefineLogEntry[]>([])
const isRefining = ref(false)

// ★ 设定圣经：精修师必须知道人物/世界规则，否则会把"梅子姐"改成"梅子姐姐"之类破坏原义
const studioBible = ref<StudioBible | null>(null)
const studioBiblePrompt = computed(() => studioBible.value ? formatStudioBibleForPrompt(studioBible.value) : '')
function withBibleSystem(base: string): string {
  const block = studioBiblePrompt.value
  return block ? `${base}\n\n【★ 设定圣经（严格遵守，不得推翻）】\n${block}` : base
}
async function loadStudioBible() {
  try {
    const raw = await ipcReadSharedFile('studio_bible.json')
    if (raw && raw.trim() && raw.trim() !== '{}') {
      studioBible.value = normalizeStudioBible(JSON.parse(raw))
      return
    }
  } catch { /* 未创建 bible 是正常状态 */ }
  studioBible.value = null
}
const refineryStatus = ref('就绪')
const importSource = ref<'publishing' | 'file'>('publishing')
const showRules = ref(true)
const viewMode = ref<'side-by-side' | 'diff'>('side-by-side')
const fileImportContent = ref('')

function triggerFileInput() {
  fileInput.value?.click()
}

// 三栏拖拽
const sizes = ref([28, 40, 32])
let dragState: { startX: number; index: number; startSizes: number[] } | null = null

// 精修规则
const rules = ref({
  sentenceClean: true,    // 句式黑名单清洗
  paragraphSplit: true,    // 段落拆分
  llmRefine: true,        // AI精修
  qualityCheck: true,       // 质量检查
  maxParagraphLen: 150,    // 段落上限字数
  connectorThreshold: 5,    // 连接词密度阈值（每千字）
})

// ── 计算属性 ─────────────────────────────────────────────────────────────────

const progressPercent = computed(() => {
  if (importedChapters.value.length === 0) return 0
  const done = refinedChapters.value.filter(c => c.status === 'done').length
  return Math.round((done / importedChapters.value.length) * 100)
})

// ── 生命周期 ──────────────────────────────────────────────────────────────────

onMounted(async () => {
  await loadPublishingChapters()
  await loadRefineryState()
  await loadStudioBible()
  appendLog('info', studioBiblePrompt.value ? `精修工厂已启动（已注入 ${studioBiblePrompt.value.length} 字设定圣经）` : '精修工厂已启动')
})

onUnmounted(() => {
  saveRefineryState()
})

// ── 核心方法 ─────────────────────────────────────────────────────────────────

async function loadPublishingChapters() {
  try {
    const raw = await readSharedFile('publishing_state.json')
    if (!raw) return
    const state = JSON.parse(raw)
    if (state.chapters && Array.isArray(state.chapters)) {
      publishingChapters.value = state.chapters
        .filter((c: any) => c.status === 'approved')
        .map((c: any) => ({
          index: c.index,
          title: c.title || `第${c.index + 1}章`,
          content: c.content || ''
        }))
      appendLog('info', `已加载出版工厂 ${publishingChapters.value.length} 章已通过章节`)
    }
  } catch (e: any) {
    appendLog('warn', `加载出版工厂章节失败：${e.message || e}`)
  }
}

async function importFromPublishing(mode: 'all' | 'single') {
  await loadPublishingChapters()
  if (publishingChapters.value.length === 0) {
    appendLog('error', '出版工厂暂无已通过章节')
    return
  }
  if (mode === 'all') {
    importedChapters.value = [...publishingChapters.value]
    appendLog('success', `已导入全部 ${importedChapters.value.length} 章`)
  } else {
    // 单章：选中当前 selectedImportChapter 或第一个
    if (selectedImportChapter.value) {
      const exists = importedChapters.value.some(c => c.index === selectedImportChapter.value!.index)
      if (!exists) {
        importedChapters.value.push({ ...selectedImportChapter.value })
        appendLog('success', `已导入第${selectedImportChapter.value.index + 1}章`)
      } else {
        appendLog('warn', '该章节已导入')
      }
    } else if (publishingChapters.value.length > 0) {
      importedChapters.value.push({ ...publishingChapters.value[0] })
      appendLog('success', `已导入第1章（默认）`)
    }
  }
  await saveRefineryState()
}

function handleFileImport(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = (e) => {
    fileImportContent.value = e.target?.result as string || ''
    // 简单按章分割
    const text = fileImportContent.value
    const chapters = parseChaptersFromFile(text)
    importedChapters.value.push(...chapters)
    appendLog('success', `从文件导入 ${chapters.length} 章`)
  }
  reader.readAsText(file, 'utf-8')
}

function parseChaptersFromFile(text: string): Array<{ index: number; title: string; content: string }> {
  // 按"第X章"分割
  const regex = /第([一二三四五六七八九十\d]+)[章篇节]/g
  const parts = text.split(regex)
  const result: Array<{ index: number; title: string; content: string }> = []
  // 简化处理：整体作为一章
  if (parts.length <= 1) {
    result.push({ index: 0, title: '导入章节', content: text })
  }
  return result
}

async function startRefinery() {
  if (importedChapters.value.length === 0) {
    appendLog('error', '请先导入章节')
    return
  }
  isRefining.value = true
  refineryStatus.value = '精修中…'
  appendLog('info', `开始精修，共 ${importedChapters.value.length} 章`)

  for (const ch of importedChapters.value) {
    if (isChapterRefined(ch.index)) {
      appendLog('info', `第${ch.index + 1}章 已精修，跳过`)
      continue
    }
    await refineChapter(ch)
  }

  isRefining.value = false
  refineryStatus.value = '精修完成'
  appendLog('success', '全部章节精修完成')
  await saveRefineryState()
}

async function refineChapter(ch: { index: number; title: string; content: string }) {
  appendLog('info', `─ 开始精修：第${ch.index + 1}章 ${ch.title}`)
  // ★ 若此章已存在精修记录（重新精修场景），复用旧记录并把当前 refinedContent 存入
  // previousRefinedContent，保证用户能通过"回滚上版"翻回来。
  const existing = refinedChapters.value.find(c => c.index === ch.index)
  let refCh: RefinedChapter
  if (existing) {
    if (existing.refinedContent && existing.refinedContent.trim().length > 20) {
      existing.previousRefinedContent = existing.refinedContent
      existing.previousRefinedAt = new Date().toISOString()
    }
    existing.originalContent = ch.content
    existing.refinedContent = ''
    existing.score = 0
    existing.report = null
    existing.status = 'refining'
    refCh = existing
  } else {
    refCh = {
      index: ch.index,
      title: ch.title,
      originalContent: ch.content,
      refinedContent: '',
      score: 0,
      report: null,
      status: 'refining',
      log: []
    }
    refinedChapters.value.push(refCh)
  }
  currentRefinedChapter.value = refCh

  let content = ch.content

  // Step 1: 规则引擎 — 句式清洗
  if (rules.value.sentenceClean) {
    appendLog('info', '  ▶ 规则引擎：句式清洗')
    content = applySentenceCleaning(content)
    appendLog('success', '  ✓ 句式清洗完成')
  }

  // Step 2: 规则引擎 — 段落拆分
  if (rules.value.paragraphSplit) {
    appendLog('info', '  ▶ 规则引擎：段落拆分')
    content = applyParagraphSplit(content, rules.value.maxParagraphLen)
    appendLog('success', `  ✓ 段落拆分完成（共${splitParagraphs(content).length}段）`)
  }

  // Step 3: AI精修（DeepSeek Flash）
  if (rules.value.llmRefine) {
    appendLog('info', '  ▶ AI精修：调用 DeepSeek Flash')
    content = await aiRefine(content, ch)
    if (content) {
      refCh.refinedContent = content
      appendLog('success', '  ✓ AI精修完成')
    } else {
      appendLog('error', '  ✗ AI精修失败，保留规则引擎结果')
      refCh.refinedContent = content || refCh.originalContent
    }
  } else {
    refCh.refinedContent = content
  }

  // Step 4: 质量检查（MiniMax）
  if (rules.value.qualityCheck) {
    appendLog('info', '  ▶ 质量检查：调用 MiniMax')
    const report = await qualityCheck(refCh.refinedContent)
    refCh.report = report
    refCh.score = report.overallScore
    currentQualityReport.value = report
    appendLog('success', `  ✓ 质量检查完成，综合评分 ${report.overallScore}`)
  }

  refCh.status = 'done'
  refCh.refinedContent = content || refCh.originalContent
  await saveRefineryState()
}

// ── 规则引擎 ─────────────────────────────────────────────────────────────────

function applySentenceCleaning(text: string): string {
  let result = text
  // "不是…而是…" → 直接说结论
  result = result.replace(/不是[^\n]{0,30}而是/g, (match) => {
    const idx = match.indexOf('而是')
    return idx >= 0 ? match.substring(idx + 2) : match
  })
  // 连接词删除
  const connectors = ['首先[，。]', '其次[，。]', '最后[，。]', '综上所述[，。]', '总而言之[，。]', '值得注意的是[，。]', '在当今[，。]', '在当下[，。]', '不可否认[，。]', '从某种意义上来说[，。]']
  for (const pattern of connectors) {
    result = result.replace(new RegExp(pattern, 'g'), '')
  }
  return result
}

function applyParagraphSplit(text: string, maxLen: number): string {
  const paragraphs = splitParagraphs(text)
  const result: string[] = []
  for (const para of paragraphs) {
    if (para.length <= maxLen) {
      result.push(para)
      continue
    }
    // 超过上限 → 按句子拆分
    const sentences = para.split(/(?<=[。！？\n])/)
    let current = ''
    for (const sent of sentences) {
      if ((current + sent).length > maxLen && current.length > 0) {
        result.push(current.trim())
        current = sent
      } else {
        current += sent
      }
    }
    if (current.trim()) result.push(current.trim())
  }
  return result.join('\n\n')
}

// ── AI 精修 ──────────────────────────────────────────────────────────────────

const { content: streamContent, isStreaming, invokeStream, reset: resetStream } = useAgentStream()

async function aiRefine(content: string, ch: { index: number; title: string; content: string }): Promise<string> {
  const sampleText = await loadNovelSamples()
  const system = `你是一个专业网文精修师。你的任务是去除AI写作痕迹，让文本更像真人写的网文。

## 核心铁律（违反即失败）
1. **最小改动预算（去AI味第一哲学）**：能改一个词就不改一句，能删一句就不重写一段——每段改动越少越好，没有问题的句子原样保留
2. **专名一字不动**：人名、地名、数字、章节名、专有名词、招式名原样保留，只改腔不改字
3. **禁止精简、压缩、缩写、概括原文内容**——必须完整保留所有情节、对话、场景描写
4. **输出字数必须 ≥ 原文字数的90%**——如果原文字数3000字，输出不得低于2700字
5. **禁止整段删除**——任何段落不许凭空消失；只修改表达方式
3. 只修改表达方式，不删减任何信息

## 真人网文特征（必须模仿）
1. 一段一两句完整的话（20-80字），对话独占一行——不是十几个字一段的碎句瀑布（那是 AI 新腔）
2. 一段只收一个句号（逗号链连写、句号只落段尾）；破折号全章最多 2 处；句子白话自然，允许逗号链长句；不用"不是A而是B"及任何变体
3. 口语化对话带情绪，拌嘴有语气词；不句句挂"他说/她问"
4. 极少使用连接词（"此外""因此""综上所述"）
5. 感官驱动描写（饿/冷/痛/臭），内心写利益与风险的账，不写空洞心理
6. 幽默来自自嘲/吐槽/反差，不是段子

## 参考样本（模仿其节奏和风格）
${sampleText}

## 输出要求
- 严格保持原文情节、人物、设定不变
- 只修改表达方式，去除AI味
- 一个字都不许删减，只能改写
- 段落节奏对齐真人：长段拆开、碎段合并，一段一个完整意思
- 输出纯文本，不要JSON，不要解释`

  const userMsg = `请精修以下第${ch.index + 1}章《${ch.title}》的内容：\n\n${content}`

  try {
    resetStream()
    const result = await invokeStream('refiner', {
      system: withBibleSystem(system),
      messages: [{ role: 'user', content: userMsg }],
      temperature: 0.3,
      maxTokens: 16384,
      thinking: { type: 'disabled' }
    }, 300_000, 'refiner')
    if (result.success && result.content) {
      return result.content.trim()
    }
    return ''
  } catch (e: any) {
    appendLog('error', `  AI精修异常：${e.message || e}`)
    return ''
  }
}

async function loadNovelSamples(): Promise<string> {
  try {
    const raw = await readSharedFile('knowledge-base/novel-samples.md')
    return raw ? raw.substring(0, 3000) : ''
  } catch {
    return ''
  }
}

// ── 质量检查 ─────────────────────────────────────────────────────────────────

async function qualityCheck(content: string): Promise<QualityReport> {
  // 数值化硬指标（纯代码计算）
  const paragraphs = splitParagraphs(content)
  const avgLen = paragraphs.length > 0
    ? Math.round(paragraphs.reduce((s, p) => s + p.length, 0) / paragraphs.length)
    : 0
  const notButCount = (content.match(/不是.*而是/g) || []).length
  const connectors = ['首先', '其次', '最后', '综上所述', '总而言之', '值得注意的是', '在当今', '在当下', '不可否认']
  let connectorCount = 0
  for (const c of connectors) { connectorCount += (content.match(new RegExp(c, 'g')) || []).length }
  const connectorDensity = Math.round(connectorCount / content.length * 1000)
  // 句式重复率（简化）
  const sentences = content.split(/[。！？]/).filter(s => s.trim().length > 5)
  const unique = new Set(sentences.map(s => s.trim().substring(0, 10)))
  const sentenceRepeat = sentences.length > 0 ? Math.round((1 - unique.size / sentences.length) * 100) : 0

  // AI质检员（MiniMax）— 只做残留审计
  let aiScore = 0
  try {
    const system = `你是质量检查员，专门审计AI写作残留。只输出JSON：{"residualAI": "高/中/低", "issues": ["问题1", ...], "score": 0-100}`
    const result = await invokeStream('auditor', {
      system: withBibleSystem(system),
      messages: [{ role: 'user', content: `审计以下文本的AI残留：\n\n${content.substring(0, 2000)}` }],
      temperature: 0.1,
      maxTokens: 512
    }, 60_000, 'auditor')
    if (result.success && result.content) {
      try {
        const parsed = JSON.parse(result.content)
        aiScore = parsed.score || 0
      } catch {}
    }
  } catch {}

  const overallScore = Math.round(
    Math.max(0, 100 - Math.max(0, avgLen - 60) * 0.5 - notButCount * 10 - connectorDensity * 3 - sentenceRepeat * 0.5) * 0.5
    + aiScore * 0.5
  )

  return {
    avgParagraphLen: avgLen,
    notButCount,
    connectorDensity,
    sentenceRepeat,
    overallScore: Math.min(100, Math.max(0, overallScore))
  }
}

// ── 工具方法 ─────────────────────────────────────────────────────────────────

function splitParagraphs(text: string): string[] {
  return text.split(/\n\s*\n/).map(p => p.trim()).filter(p => p.length > 0)
}

function isChapterRefined(index: number): boolean {
  return refinedChapters.value.some(c => c.index === index && c.status === 'done')
}

// ★ 真正的段落 diff：只在选中章节且已精修时计算。
//   originalSet = 只出现在原文的段落（→ 原文栏标红：被替换掉了）
//   refinedSet  = 只出现在精修后的段落（→ 精修栏标绿：新加入的）
const diffMaps = computed<{ removed: Set<string>; added: Set<string>; stats: { unchanged: number; removed: number; added: number } }>(() => {
  const original = selectedImportChapter.value?.content ?? ''
  const refined = currentRefinedChapter.value?.refinedContent ?? ''
  if (!original || !refined) return { removed: new Set(), added: new Set(), stats: { unchanged: 0, removed: 0, added: 0 } }
  const chunks = diffProseByParagraph(original, refined)
  const removed = new Set<string>()
  const added = new Set<string>()
  for (const c of chunks) {
    if (c.kind === 'removed') removed.add(c.text)
    else if (c.kind === 'added') added.add(c.text)
  }
  return { removed, added, stats: summarizeDiff(chunks) }
})

function isOriginalParaChanged(text: string): boolean {
  return diffMaps.value.removed.has(text.trim())
}

function isRefinedParaChanged(text: string): boolean {
  return diffMaps.value.added.has(text.trim())
}

// ★ 版本对比 modal：完整段级 diff + unified/side 视图
const showDiffModal = ref(false)
function openFullDiffModal() {
  if (!selectedImportChapter.value || !currentRefinedChapter.value) return
  showDiffModal.value = true
}
function acceptRefinedVersion() {
  // 用户确认接受精修版：把 originalContent 也更新（后续再精修就以此为基）
  if (!currentRefinedChapter.value) return
  currentRefinedChapter.value.originalContent = currentRefinedChapter.value.refinedContent
  appendLog('success', '✅ 已接受当前精修版作为基版本')
}
function rollbackRefined() {
  const cur = currentRefinedChapter.value
  if (!cur || !cur.previousRefinedContent) return
  const now = cur.refinedContent
  const nowAt = new Date().toISOString()
  cur.refinedContent = cur.previousRefinedContent
  cur.previousRefinedContent = now
  cur.previousRefinedAt = nowAt
  appendLog('info', '↩️ 已回滚到上一版精修结果')
}

function selectImportChapter(ch: { index: number; title: string; content: string }) {
  selectedImportChapter.value = ch
  const refined = refinedChapters.value.find(c => c.index === ch.index && c.status === 'done')
  if (refined) {
    currentRefinedChapter.value = refined
    currentQualityReport.value = refined.report
  } else {
    currentRefinedChapter.value = null
    currentQualityReport.value = null
  }
}

function appendLog(level: 'info' | 'warn' | 'error' | 'success', message: string) {
  refineLog.value.push({
    time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    level,
    message
  })
}

function scoreClass(value: number): string {
  if (value <= 60) return 'score-good'
  if (value <= 120) return 'score-warn'
  return 'score-bad'
}

// ── 拖拽 ─────────────────────────────────────────────────────────────────────

function startResize(event: MouseEvent, index: number) {
  dragState = {
    startX: event.clientX,
    index,
    startSizes: [...sizes.value]
  }
  const onMove = (e: MouseEvent) => {
    if (!dragState) return
    const delta = (e.clientX - dragState.startX) / (containerRef.value?.offsetWidth || 1000) * 100
    const newSizes = [...dragState.startSizes]
    newSizes[dragState.index] += delta
    newSizes[dragState.index + 1] -= delta
    if (newSizes[dragState.index] < 15) newSizes[dragState.index] = 15
    if (newSizes[dragState.index + 1] < 15) newSizes[dragState.index + 1] = 15
    sizes.value = newSizes
  }
  const onUp = () => {
    dragState = null
    document.removeEventListener('mousemove', onMove)
    document.removeEventListener('mouseup', onUp)
  }
  document.addEventListener('mousemove', onMove)
  document.addEventListener('mouseup', onUp)
}

// ── 持久化 ───────────────────────────────────────────────────────────────────

interface RefineryState {
  importedChapters: Array<{ index: number; title: string }>
  refinedChapters: Array<{ index: number; title: string; refinedContent: string; score: number; status: string }>
  rules: typeof rules.value
  lastSavedAt: string
}

async function saveRefineryState() {
  const state: RefineryState = {
    importedChapters: importedChapters.value.map(c => ({ index: c.index, title: c.title })),
    refinedChapters: refinedChapters.value.map(c => ({
      index: c.index, title: c.title, refinedContent: c.refinedContent,
      score: c.score, status: c.status
    })),
    rules: rules.value,
    lastSavedAt: new Date().toISOString()
  }
  await writeSharedFile('refinery_state.json', JSON.stringify(state, null, 2))
}

async function loadRefineryState() {
  try {
    const raw = await readSharedFile('refinery_state.json')
    if (!raw) return
    const state: RefineryState = JSON.parse(raw)
    // 恢复规则
    if (state.rules) rules.value = state.rules
    // 恢复导入章节（需要从publishingChapters补全content）
    if (state.importedChapters) {
      for (const imp of state.importedChapters) {
        const pub = publishingChapters.value.find(c => c.index === imp.index)
        if (pub && !importedChapters.value.some(c => c.index === imp.index)) {
          importedChapters.value.push({ ...pub })
        }
      }
    }
    appendLog('info', '已恢复上次精修进度')
  } catch (e: any) {
    appendLog('warn', `恢复状态失败：${e.message || e}`)
  }
}

async function resetRefinery() {
  importedChapters.value = []
  refinedChapters.value = []
  selectedImportChapter.value = null
  currentRefinedChapter.value = null
  currentQualityReport.value = null
  refineLog.value = []
  await writeSharedFile('refinery_state.json', '{}')
  appendLog('info', '已重置精修工厂')
}

async function exportRefined(mode: 'all' | 'single') {
  let targetChapters = refinedChapters.value.filter(c => c.status === 'done')
  if (targetChapters.length === 0) {
    appendLog('warn', '没有可导出的精修章节')
    return
  }

  if (mode === 'single') {
    const chapterList = targetChapters.map((c, i) => `${c.index + 1}. ${c.title} (评分${c.score})`).join('\n')
    const input = prompt(`输入要导出的章节号（如 3）：\n\n${chapterList}`)
    if (!input) return
    const chNum = parseInt(input)
    if (isNaN(chNum) || chNum < 1 || chNum > refinedChapters.value.length) {
      appendLog('error', `无效章节号：${input}`)
      return
    }
    const found = refinedChapters.value[chNum - 1]
    if (found.status !== 'done') {
      appendLog('error', `第${chNum}章尚未精修完成`)
      return
    }
    targetChapters = [found]
  }

  appendLog('info', `开始导出${targetChapters.length}章为DOCX...`)

  try {
    const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, PageBreak } = await import('docx')

    const title = '精修稿'
    const children: any[] = []

    // 封面页
    if (mode === 'all') {
      children.push(
        new Paragraph({ spacing: { after: 400 }, children: [] }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 200 },
          children: [new TextRun({ text: title, bold: true, size: 56, font: 'Microsoft YaHei' })]
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 200 },
          children: [new TextRun({ text: `共${targetChapters.length}章`, size: 24, font: 'Microsoft YaHei', color: '666666' })]
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 400 },
          children: [new TextRun({ text: `导出时间：${new Date().toLocaleString('zh-CN')}`, size: 20, font: 'Microsoft YaHei', color: '999999' })]
        }),
        new Paragraph({ children: [new PageBreak()] })
      )
      // 目录
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          spacing: { after: 200 },
          children: [new TextRun({ text: '目录', bold: true, size: 32, font: 'Microsoft YaHei' })]
        })
      )
      for (const ch of targetChapters) {
        children.push(
          new Paragraph({
            spacing: { after: 80 },
            children: [new TextRun({ text: `${ch.index + 1}. ${ch.title}（评分${ch.score}）`, size: 22, font: 'Microsoft YaHei' })]
          })
        )
      }
      children.push(new Paragraph({ children: [new PageBreak()] }))
    }

    // 正文
    for (const ch of targetChapters) {
      const content = ch.refinedContent || ''
      const lines = content.split('\n')

      // 章节标题
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 400, after: 200 },
          children: [new TextRun({ text: ch.title, bold: true, size: 32, font: 'Microsoft YaHei' })]
        })
      )

      // 质量评分
      if (ch.report) {
        children.push(
          new Paragraph({
            spacing: { after: 120 },
            children: [new TextRun({ text: `【质量评分：${ch.score}分 | 段落均长${ch.report.avgParagraphLen}字 | AI句式${ch.report.notButCount}处】`, size: 18, font: 'Microsoft YaHei', color: '999999', italics: true })]
          })
        )
      }

      // 正文段落
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed) continue
        if (trimmed.startsWith('#')) continue
        if (trimmed === '---' || trimmed === '***') {
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 200, after: 200 },
              children: [new TextRun({ text: '* * *', size: 24, font: 'Microsoft YaHei', color: '999999' })]
            })
          )
          continue
        }
        children.push(
          new Paragraph({
            indent: { firstLine: 480 },
            spacing: { after: 120, line: 360 },
            children: [new TextRun({ text: trimmed, size: 24, font: 'Microsoft YaHei' })]
          })
        )
      }
      children.push(new Paragraph({ children: [new PageBreak()] }))
    }

    const doc = new Document({ sections: [{ properties: {}, children }] })
    const blob = await Packer.toBlob(doc)
    const arrayBuffer = await blob.arrayBuffer()
    const uint8 = new Uint8Array(arrayBuffer)

    // 保存到 shared_workspace/精修稿/ 目录
    const { writeBinarySharedFile } = await import('@/api/ipc')
    const safeTitle = '精修稿'
    let docxFile: string
    if (mode === 'single') {
      const ch = targetChapters[0]
      docxFile = `第${ch.index + 1}章_${ch.title.replace(/[\\/:*?"<>|]/g, '_')}.docx`
    } else {
      docxFile = `全部_${new Date().toISOString().slice(0, 10)}.docx`
    }
    await writeBinarySharedFile(`${safeTitle}/${docxFile}`, Array.from(uint8))
    const fullPath = `${safeTitle}/${docxFile}`
    appendLog('success', `导出成功：${fullPath}`)
    alert(`✅ 导出成功！\n\n文件：${docxFile}\n位置：D:\\Omni-Factory\\shared_workspace\\${safeTitle}\\`)
  } catch (e: any) {
    appendLog('error', '导出失败：' + (e.message || String(e)))
    alert(`❌ 导出失败：${e.message || String(e)}`)
  }
}

// ── 初始化 ───────────────────────────────────────────────────────────────────

onMounted(() => {
  appendLog('info', '精修工厂 v1.0 就绪')
})
</script>

<style scoped>
.refinery-factory { flex: 1; display: flex; flex-direction: column; overflow: hidden; background: var(--bg); color: var(--text); min-height: 0; }

/* ── 控制台 ────────────────────────────────────────────────────────────────── */
.control-console {
  display: flex; justify-content: space-between; align-items: center;
  padding: 8px 16px; background: var(--bg-secondary);
  border-bottom: 1px solid var(--border); flex-shrink: 0;
}
.console-left { display: flex; gap: 8px; flex-wrap: wrap; }
.console-right { display: flex; align-items: center; gap: 12px; }
.console-stat { font-size: 12px; color: var(--text-secondary); }
.btn-console {
  height: 32px; padding: 0 14px; border-radius: var(--radius); font-size: 12px;
  border: 1px solid var(--border); background: var(--bg-tertiary);
  color: var(--text); cursor: pointer; transition: all 0.15s;
}
.btn-console:hover:not(:disabled) { background: var(--surface); border-color: var(--border-strong); }
.btn-console:disabled { opacity: 0.4; cursor: not-allowed; }
.btn-console.primary { background: var(--accent); color: white; border-color: var(--accent); }
.btn-console.danger { border-color: var(--danger); color: var(--danger); }
.btn-console.btn-export-docx { background: var(--accent-subtle); color: var(--accent); border-color: var(--accent); }
.coverage-bar-mini { display: flex; align-items: center; gap: 6px; font-size: 11px; }
.coverage-label { color: var(--text-muted); }
.coverage-track { width: 80px; height: 6px; background: var(--bg-tertiary); border-radius: var(--radius-full); overflow: hidden; }
.coverage-fill { height: 100%; background: var(--success); border-radius: var(--radius-full); transition: width 0.3s; }
.coverage-fill.done { background: var(--accent); }
.coverage-pct { color: var(--text-secondary); font-variant-numeric: tabular-nums; }

/* ── 三栏布局 ─────────────────────────────────────────────────────────────── */
.factory-layout { flex: 1; display: flex; overflow: hidden; min-height: 0; }
.left-panel, .center-panel, .right-panel { display: flex; flex-direction: column; overflow: hidden; min-width: 0; flex-shrink: 0; }
.resize-handle {
  width: 4px; cursor: col-resize; background: var(--border); flex-shrink: 0;
  transition: background 0.15s;
}
.resize-handle:hover { background: var(--accent); }

/* ── 子面板 ───────────────────────────────────────────────────────────────── */
.sub-panel { padding: 0 12px; display: flex; flex-direction: column; min-height: 0; }
.panel-header { display: flex; align-items: center; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid var(--border); }
.panel-header h3 { font-size: 13px; font-weight: 600; }
.panel-count { font-size: 11px; color: var(--text-muted); }
.panel-action { font-size: 11px; color: var(--accent); background: none; border: none; cursor: pointer; }

/* ── 导入章节列表 ─────────────────────────────────────────────────────────── */
.chapter-list { flex: 1; overflow-y: auto; }
.chapter-item {
  display: flex; align-items: center; gap: 8px; padding: 6px 8px;
  border-radius: var(--radius); cursor: pointer; font-size: 12px;
  border-bottom: 1px solid var(--border);
}
.chapter-item:hover { background: var(--accent-subtle); }
.chapter-item.selected { background: var(--surface); }
.chapter-item.refined .ch-num { color: var(--success); }
.ch-num { font-weight: 600; color: var(--accent); min-width: 50px; }
.ch-title { flex: 1; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.refined-badge { font-size: 10px; color: var(--success); }

.import-source-tabs { display: flex; gap: 4px; padding: 8px 0; }
.tab-btn {
  flex: 1; padding: 4px 8px; font-size: 11px; border: 1px solid var(--border);
  background: var(--bg-tertiary); color: var(--text-secondary); border-radius: var(--radius); cursor: pointer;
}
.tab-btn.active { background: var(--accent); color: white; border-color: var(--accent); }

/* ── 规则面板 ─────────────────────────────────────────────────────────────── */
.rules-panel { padding: 8px 0; font-size: 12px; }
.rule-item { display: flex; align-items: center; gap: 6px; padding: 3px 0; cursor: pointer; }
.rule-detail { margin-top: 8px; display: flex; flex-direction: column; gap: 4px; }
.rule-detail label { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--text-secondary); }
.rule-detail input[type="number"] {
  background: var(--bg); color: var(--text); border: 1px solid var(--border);
  border-radius: var(--radius); padding: 2px 4px; font-size: 11px;
}

/* ── 对照视图 ─────────────────────────────────────────────────────────────── */
.compare-container { flex: 1; display: flex; overflow: hidden; gap: 8px; padding: 8px; min-height: 0; }
.compare-container.diff { flex-direction: column; }
.compare-pane { flex: 1; display: flex; flex-direction: column; overflow: hidden; min-height: 0; }
.pane-header {
  font-size: 12px; font-weight: 600; padding: 4px 8px; background: var(--bg-secondary);
  border-radius: var(--radius) var(--radius) 0 0; display: flex; align-items: center; justify-content: space-between;
}
.refine-score { font-size: 11px; color: var(--success); }
.pane-content { flex: 1; overflow-y: auto; padding: 12px; background: var(--bg-secondary); font-size: 13px; line-height: 1.8; min-height: 0; }
.pane-empty { flex: 1; display: flex; align-items: center; justify-content: center; color: var(--text-muted); font-size: 13px; }
.paragraph { margin-bottom: 12px; text-indent: 2em; }
/* 原文栏里被替换掉的段落染红；精修栏里新增的段落染绿。
   通过组件级 class chain 区分：.original .changed → 红，.refined .changed → 绿。 */
.compare-pane.original .paragraph.changed { background: color-mix(in srgb, var(--danger) 8%, transparent); border-left: 3px solid var(--danger); padding-left: 4px; }
.compare-pane.refined .paragraph.changed { background: color-mix(in srgb, var(--success) 8%, transparent); border-left: 3px solid var(--success); padding-left: 4px; }

.view-toggle { display: flex; gap: 4px; align-items: center; }
.view-toggle button {
  padding: 2px 8px; font-size: 11px; border: 1px solid var(--border);
  background: transparent; color: var(--text-secondary); border-radius: var(--radius); cursor: pointer;
  font-family: var(--font-serif);
}
.view-toggle button.active { background: var(--accent); color: var(--paper, #f6f1e6); border-color: var(--accent); }
.btn-full-diff { color: var(--accent) !important; border-color: var(--accent) !important; margin-left: 6px; }
.btn-full-diff:hover { background: color-mix(in srgb, var(--accent) 12%, transparent) !important; }

.diff-summary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border-bottom: 1px solid var(--border);
  background: var(--bg-secondary);
  font-family: var(--font-mono);
  font-size: 11px;
}
.diff-badge {
  display: inline-block;
  padding: 1px 6px;
  border-radius: var(--radius);
  border: 1px solid;
}
.diff-badge.removed { color: var(--danger); border-color: var(--danger); }
.diff-badge.added { color: var(--success); border-color: var(--success); }
.diff-badge.unchanged { color: var(--text-muted); border-color: var(--border); }
.btn-rollback-mini, .btn-accept-mini {
  margin-left: auto;
  padding: 2px 8px;
  border-radius: var(--radius);
  border: 1px solid;
  background: transparent;
  cursor: pointer;
  font-family: var(--font-serif);
  font-size: 11px;
}
.btn-rollback-mini { color: var(--warning); border-color: var(--warning); }
.btn-rollback-mini:hover { background: color-mix(in srgb, var(--warning) 12%, transparent); }
.btn-accept-mini { color: var(--success); border-color: var(--success); margin-left: 6px; }
.btn-accept-mini:hover { background: color-mix(in srgb, var(--success) 12%, transparent); }

/* ── 日志 ──────────────────────────────────────────────────────────────────── */
.refine-log { flex: 1; overflow-y: auto; padding: 4px 0; font-size: 11px; }
.log-entry { display: flex; gap: 6px; padding: 2px 0; align-items: flex-start; }
.log-time { color: var(--text-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
.log-msg { color: var(--text-secondary); }
.log-entry.info .log-msg { color: var(--text-secondary); }
.log-entry.success .log-msg { color: var(--success); }
.log-entry.warn .log-msg { color: var(--warning); }
.log-entry.error .log-msg { color: var(--danger); }

/* ── 质量报告 ──────────────────────────────────────────────────────────────── */
.quality-report { flex: 1; overflow-y: auto; padding: 4px 0; }
.report-content { display: flex; flex-direction: column; gap: 6px; }
.report-item { display: flex; justify-content: space-between; font-size: 12px; padding: 4px 0; border-bottom: 1px solid var(--border); }
.report-label { color: var(--text-secondary); }
.report-value { font-weight: 600; font-variant-numeric: tabular-nums; }
.score-good { color: var(--success); }
.score-warn { color: var(--warning); }
.score-bad { color: var(--danger); }
.score-final { color: var(--accent); font-size: 14px; }

/* ── 空状态 ────────────────────────────────────────────────────────────────── */
.empty-hint { display: flex; align-items: center; justify-content: center; height: 100%; color: var(--text-muted); font-size: 13px; }

/* ── 文件导入 ──────────────────────────────────────────────────────────────── */
.file-import-area { padding: 8px; }
.file-preview { font-size: 11px; color: var(--text-secondary); white-space: pre-wrap; }
</style>
