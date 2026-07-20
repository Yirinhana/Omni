<template>
  <div class="spike-page">
    <header class="spike-header">
      <div>
        <div class="eyebrow">NOVGEN SLICE 0.5</div>
        <h1>侍从链路实验台</h1>
        <p>《全城都忘了第十三天》 · 五章固定风险样本</p>
      </div>
      <div class="header-actions">
        <button class="icon-button" title="回主界面" @click="goHome">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
        </button>
        <button class="icon-button" title="打开实验报告" :disabled="!report" @click="revealReport">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></svg>
        </button>
        <button class="icon-button" title="打开工作区" @click="openWorkspace">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/></svg>
        </button>
        <button v-if="running" class="command-button danger" @click="cancelRun">
          <svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12"/></svg>
          停止
        </button>
        <button v-else class="command-button primary" @click="startRun">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          开始五章验证
        </button>
      </div>
    </header>

    <section class="model-strip" aria-label="模型策略">
      <span><i class="model-dot deepseek"></i>谋篇 / 史官 / 序监 / 监制 / 试读 <strong>DeepSeek V4 Flash</strong></span>
      <span><i class="model-dot qianqiu"></i>砚秋 <strong>MiniMax-M3</strong></span>
      <span><i class="model-dot minimax"></i>校书 / 降级 <strong>MiniMax-M2.7</strong></span>
      <span class="isolation-mark">实验命名空间</span>
    </section>

    <section v-if="providerNotice" class="provider-alert" role="status">
      <strong>{{ providerName(providerNotice.providerGroup) }}{{ providerNotice.kind === 'insufficient-balance' ? '余额不足' : '凭据无效' }}</strong>
      <span>本次运行已停用该供应商，并自动切换可用备用模型。</span>
    </section>

    <section class="metric-band">
      <div class="metric"><span>章节</span><strong>{{ summary.completedChapters }}/{{ summary.requestedChapters }}</strong></div>
      <div class="metric"><span>首轮结构化</span><strong>{{ percent(summary.firstPassSuccessRate) }}</strong></div>
      <div class="metric"><span>语义重试</span><strong>{{ percent(summary.semanticRetryRate) }}</strong></div>
      <div class="metric"><span>降级</span><strong>{{ summary.fallbackCount }}</strong></div>
      <div class="metric"><span>Token</span><strong>{{ compactNumber(summary.inputTokens + summary.outputTokens) }}</strong></div>
      <div class="metric"><span>平均首字</span><strong>{{ duration(summary.averageFirstTokenMs) }}</strong></div>
      <div class="metric"><span>关键路径</span><strong>{{ duration(summary.criticalPathMs) }}</strong></div>
    </section>

    <div class="experiment-grid">
      <section class="chapter-rail">
        <div class="section-title">
          <h2>五章进程</h2>
          <span :class="['run-status', status]">{{ statusLabel }}</span>
        </div>
        <button
          v-for="chapter in chapterRows"
          :key="chapter.index"
          class="chapter-row"
          :class="{ active: selectedChapter === chapter.index }"
          @click="selectedChapter = chapter.index"
        >
          <span class="chapter-number">{{ String(chapter.index).padStart(2, '0') }}</span>
          <span class="chapter-copy">
            <strong>{{ chapter.title }}</strong>
            <small>{{ coverageLabel(chapter.coverage) }}</small>
          </span>
          <span :class="['state-dot', chapter.status]"></span>
        </button>
      </section>

      <section class="stage-pane">
        <div class="section-title">
          <h2>{{ selectedContract?.title || '侍从动态' }}</h2>
          <span>{{ selectedStages.length }} 个阶段</span>
        </div>
        <div v-if="selectedStages.length" class="stage-list">
          <button
            v-for="stage in selectedStages"
            :key="stage.id"
            class="stage-row"
            :class="{ active: selectedStage?.id === stage.id }"
            @click="selectedStageId = stage.id"
          >
            <span :class="['stage-state', stage.status]">
              <svg v-if="stage.status === 'completed'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
              <svg v-else-if="stage.status === 'failed'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
              <span v-else></span>
            </span>
            <span class="stage-copy"><strong>{{ stage.label }}</strong><small>{{ stageDetail(stage) }}</small></span>
            <time>{{ duration(stage.durationMs ?? null) }}</time>
          </button>
        </div>
        <div v-else class="empty-state">
          <span class="empty-seal">验</span>
          <strong>{{ running ? '正在装配章节任务' : '等待实验' }}</strong>
        </div>
      </section>

      <section class="detail-pane">
        <div class="detail-tabs">
          <button :class="{ active: detailTab === 'activity' }" @click="detailTab = 'activity'">阶段详情</button>
          <button :class="{ active: detailTab === 'sample' }" @click="detailTab = 'sample'">正文样本</button>
        </div>

        <div v-if="detailTab === 'activity'" class="detail-content">
          <template v-if="selectedStage">
            <div class="detail-heading">
              <span :class="['state-dot', selectedStage.status]"></span>
              <div><h2>{{ selectedStage.label }}</h2><p>{{ selectedStage.status }}</p></div>
            </div>
            <dl class="detail-stats">
              <div><dt>排队</dt><dd>{{ duration(selectedStage.queueMs ?? null) }}</dd></div>
              <div><dt>首字</dt><dd>{{ duration(selectedStage.firstTokenMs ?? null) }}</dd></div>
              <div><dt>执行</dt><dd>{{ duration(selectedStage.durationMs ?? null) }}</dd></div>
              <div><dt>尝试</dt><dd>{{ selectedStage.attemptCount ?? 0 }}</dd></div>
              <div><dt>输入</dt><dd>{{ selectedStage.inputTokens ?? 0 }}</dd></div>
              <div><dt>输出</dt><dd>{{ selectedStage.outputTokens ?? 0 }}</dd></div>
            </dl>
            <div v-if="selectedStage.error" class="error-block">{{ selectedStage.error }}</div>
            <div class="dependency-block">
              <span>依赖</span>
              <p>{{ selectedStage.dependencies.length ? selectedStage.dependencies.join(' · ') : '起始任务' }}</p>
            </div>
          </template>
          <div v-else class="empty-state compact"><strong>选择一个阶段</strong></div>
        </div>

        <div v-else class="sample-content">
          <template v-if="selectedSample">
            <header><span>第 {{ selectedSample.chapterIndex }} 章</span><h2>{{ selectedSample.title }}</h2></header>
            <article>{{ selectedSample.finalText.chapter }}</article>
          </template>
          <div v-else class="empty-state compact"><strong>章节通过最终门禁后显示</strong></div>
        </div>
      </section>
    </div>

    <footer class="spike-footer">
      <span>{{ latestMessage }}</span>
      <span v-if="errorMessage" class="footer-error">{{ errorMessage }}</span>
      <code v-if="report">{{ report.reportJsonPath }}</code>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { openSharedWorkspace, revealSharedFile } from '@/api/ipc'
import { SubagentTaskRuntime } from '@/runtime/subagents/taskRuntime'
import type { ProviderUnavailableEvent } from '@/runtime/subagents/types'
import { createVueSubagentStreamClient, type SubagentStreamRequest } from '@/runtime/subagents/vueStreamClient'
import { createIpcSpikeFileStorage } from '@/runtime/spike/ipcSpikeFileStorage'
import { SpikeBookCommitStore } from '@/runtime/spike/spikeBookCommitStore'
import type { SpikeStageRecord } from '@/runtime/spike/chapterSpikeDag'
import type { SpikeBookAssets, SpikeCommittedChapter } from '@/runtime/spike/spikeChapterRunner'
import {
  runSpikeExperiment,
  type SpikeExperimentReport,
  type SpikeExperimentSummary
} from '@/runtime/spike/spikeExperimentRunner'
import { SPIKE_SAMPLE_BOOK } from '@/runtime/spike/spikeSample'
import { useFactoryConfigStore } from '@/stores/factoryConfig'

defineOptions({ name: 'SpikeLab' })

const route = useRoute()
const router = useRouter()

/** 回主界面（实验台是隐藏路由，此前进来就出不去——真机用户反馈） */
function goHome() { void router.push('/agent') }
const factoryConfig = useFactoryConfigStore()
const running = ref(false)
const status = ref<'idle' | 'running' | 'completed' | 'failed' | 'cancelled'>('idle')
const report = ref<SpikeExperimentReport | null>(null)
const stagesByChapter = ref<Record<number, SpikeStageRecord[]>>({})
const committedChapters = ref<SpikeCommittedChapter[]>([])
const selectedChapter = ref(1)
const selectedStageId = ref('')
const detailTab = ref<'activity' | 'sample'>('activity')
const latestMessage = ref('实验资产与正式书籍完全隔离')
const errorMessage = ref('')
const providerNotice = ref<ProviderUnavailableEvent | null>(null)
let controller: AbortController | null = null

const emptySummary: SpikeExperimentSummary = {
  requestedChapters: 5, completedChapters: 0, failedChapters: 0,
  structuredTasks: 0, firstPassSuccessRate: 0, syntaxRepairRate: 0,
  semanticRetryRate: 0, fallbackCount: 0, inputTokens: 0, outputTokens: 0,
  costCny: null, totalDurationMs: 0, criticalPathMs: 0,
  averageFirstTokenMs: null, p95FirstTokenMs: null
}
const summary = computed(() => report.value?.summary ?? emptySummary)
const selectedContract = computed(() => SPIKE_SAMPLE_BOOK.chapters.find(item => item.index === selectedChapter.value))
const selectedStages = computed(() => stagesByChapter.value[selectedChapter.value] ?? [])
const selectedStage = computed(() => selectedStages.value.find(item => item.id === selectedStageId.value) ?? selectedStages.value[selectedStages.value.length - 1])
const selectedSample = computed(() => committedChapters.value.find(item => item.chapterIndex === selectedChapter.value))
const statusLabel = computed(() => ({
  idle: '待运行', running: '运行中', completed: '已完成', failed: '有失败', cancelled: '已停止'
})[status.value])
const chapterRows = computed(() => SPIKE_SAMPLE_BOOK.chapters.map(chapter => {
  const record = report.value?.chapters.find(item => item.chapterIndex === chapter.index)
  const stages = stagesByChapter.value[chapter.index] ?? []
  const isActive = running.value && stages.some(item => item.status === 'running')
  return {
    ...chapter,
    status: record?.status === 'completed' || record?.status === 'already-committed'
      ? 'completed'
      : record?.status === 'failed' ? 'failed' : isActive ? 'running' : 'pending'
  }
}))

async function startRun() {
  running.value = true
  status.value = 'running'
  report.value = null
  stagesByChapter.value = {}
  committedChapters.value = []
  selectedChapter.value = 1
  selectedStageId.value = ''
  errorMessage.value = ''
  providerNotice.value = null
  controller = new AbortController()
  const stamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14)
  const runId = `slice05-${stamp}`
  const bookId = `slice05-book-${stamp}`
  const files = createIpcSpikeFileStorage()
  const store = new SpikeBookCommitStore<SpikeBookAssets>(files)
  const runtime = new SubagentTaskRuntime<SubagentStreamRequest>({
    createStreamClient: createVueSubagentStreamClient,
    resolveProviderGroup(modelRole) {
      return factoryConfig.getRoleConfig(modelRole)?.provider ?? modelRole
    },
    onProviderUnavailable(event) {
      providerNotice.value = event
      latestMessage.value = `${providerName(event.providerGroup)}不可用，后续任务已切换备用模型`
    },
    async persistRawAttempt({ task, attemptId, content }) {
      const path = `novgen_spike/runs/${task.runId}/attempts/${task.taskId}/${attemptId}.txt`
      await files.write(path, content)
      return path
    }
  })

  const chapterIndices = typeof route.query.chapters === 'string'
    ? route.query.chapters.split(',')
      .map(value => Number.parseInt(value, 10))
      .filter(value => Number.isInteger(value) && value > 0)
    : []

  try {
    const result = await runSpikeExperiment({
      identity: {
        bookId, runId, batchId: `batch-${stamp}`,
        taskVersion: 1, lockVersion: 1, instructionVersion: 1
      },
      runtime,
      store,
      files,
      chapterIndices: chapterIndices.length > 0 ? chapterIndices : undefined,
      signal: controller.signal,
      maxConcurrency: 6,
      onReport(snapshot) {
        report.value = snapshot
      },
      onProgress(progress) {
        selectedChapter.value = progress.chapterIndex
        latestMessage.value = progress.message
        if (!progress.stage) return
        const current = stagesByChapter.value[progress.chapterIndex] ?? []
        const index = current.findIndex(item => item.id === progress.stage!.id)
        const next = [...current]
        if (index >= 0) next[index] = progress.stage
        else next.push(progress.stage)
        stagesByChapter.value = { ...stagesByChapter.value, [progress.chapterIndex]: next }
        selectedStageId.value = progress.stage.id
      }
    })
    report.value = result
    status.value = result.status
    const state = await store.readBookState(bookId)
    committedChapters.value = state?.assets?.chapters ?? []
    if (committedChapters.value.length > 0) {
      selectedChapter.value = committedChapters.value[committedChapters.value.length - 1].chapterIndex
      detailTab.value = result.status === 'completed' ? 'sample' : 'activity'
    }
    latestMessage.value = result.status === 'completed' ? '五章风险样本已完成，等待人工阅读' : `实验结束：${result.status}`
  } catch (error) {
    status.value = controller.signal.aborted ? 'cancelled' : 'failed'
    errorMessage.value = error instanceof Error ? error.message : String(error)
    latestMessage.value = '实验未完成'
  } finally {
    running.value = false
    controller = null
  }
}

function cancelRun() {
  controller?.abort()
  latestMessage.value = '正在停止当前侍从任务'
}

async function openWorkspace() {
  try { await openSharedWorkspace() } catch (error) { errorMessage.value = String(error) }
}

async function revealReport() {
  if (!report.value) return
  try { await revealSharedFile(report.value.reportMarkdownPath) } catch (error) { errorMessage.value = String(error) }
}

function coverageLabel(coverage: string) {
  return ({
    progression: '普通推进', dialogue: '多人对话',
    'knowledge-isolation': '知识隔离', action: '关键行动', 'long-context': '长上下文'
  } as Record<string, string>)[coverage] ?? coverage
}

function stageDetail(stage: SpikeStageRecord) {
  if (stage.error) return stage.error
  if (stage.status === 'running') return '侍从正在工作'
  if (stage.status === 'completed') return `${stage.attemptCount ?? 0} 次尝试 · ${stage.inputTokens ?? 0}/${stage.outputTokens ?? 0} tok`
  if (stage.status === 'skipped') return '上游门禁未通过'
  return '等待依赖'
}

function duration(value: number | null) {
  if (value === null || value === undefined) return '—'
  if (value < 1_000) return `${Math.round(value)}ms`
  if (value < 60_000) return `${(value / 1_000).toFixed(1)}s`
  return `${(value / 60_000).toFixed(1)}m`
}

function percent(value: number) { return `${(value * 100).toFixed(0)}%` }
function compactNumber(value: number) { return value >= 10_000 ? `${(value / 1_000).toFixed(1)}k` : value.toLocaleString() }
function providerName(provider: string) {
  return ({ deepseek: 'DeepSeek', minimax: 'MiniMax' } as Record<string, string>)[provider] ?? provider
}

onMounted(() => {
  if (route.query.autorun === '1' && !running.value) void startRun()
})
</script>

<style scoped>
.spike-page { min-height: 100%; padding: 32px 36px 20px; background: var(--bg); color: var(--text); font-family: var(--font-sans); }
.spike-header { display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; padding-bottom: 22px; border-bottom: 1px solid var(--border); }
.eyebrow { color: var(--accent); font-size: 11px; font-weight: 700; letter-spacing: 0; margin-bottom: 7px; }
.spike-header h1 { margin: 0; font: 700 25px/1.25 var(--font-serif); }
.spike-header p { margin: 7px 0 0; color: var(--text-muted); font-size: 13px; }
.header-actions { display: flex; gap: 8px; align-items: center; }
.icon-button, .command-button { height: 36px; border: 1px solid var(--border); background: var(--surface); color: var(--text-secondary); border-radius: 5px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.icon-button { width: 36px; padding: 0; }
.icon-button svg, .command-button svg { width: 16px; height: 16px; }
.icon-button:disabled { opacity: .4; cursor: default; }
.command-button { gap: 7px; padding: 0 14px; font-weight: 600; }
.command-button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.command-button.danger { background: var(--danger); border-color: var(--danger); color: #fff; }
.model-strip { min-height: 42px; display: flex; align-items: center; gap: 22px; border-bottom: 1px solid var(--border); color: var(--text-muted); font-size: 11px; }
.model-strip span { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.model-strip strong { color: var(--text-secondary); font-weight: 600; }
.model-dot { width: 7px; height: 7px; border-radius: 50%; }
.model-dot.deepseek { background: #337c78; }.model-dot.qianqiu { background: var(--accent); }.model-dot.minimax { background: #b47a2a; }
.model-strip .isolation-mark { margin-left: auto; border: 1px solid var(--border); padding: 3px 7px; border-radius: 4px; color: var(--success); }
.provider-alert { min-height: 40px; display: flex; align-items: center; gap: 10px; padding: 7px 12px; border-bottom: 1px solid color-mix(in srgb, var(--warning) 38%, var(--border)); background: color-mix(in srgb, var(--warning) 8%, var(--bg)); color: var(--text-secondary); font-size: 11px; }
.provider-alert strong { color: var(--warning); }
.metric-band { display: grid; grid-template-columns: repeat(7, minmax(92px, 1fr)); border-bottom: 1px solid var(--border); }
.metric { padding: 15px 16px 14px 0; min-width: 0; }
.metric + .metric { border-left: 1px solid var(--border); padding-left: 16px; }
.metric span { display: block; color: var(--text-muted); font-size: 10px; margin-bottom: 4px; }
.metric strong { font: 600 17px/1.2 var(--font-mono); letter-spacing: 0; }
.experiment-grid { min-height: 520px; height: calc(100vh - 286px); display: grid; grid-template-columns: 230px minmax(330px, .9fr) minmax(380px, 1.1fr); border-bottom: 1px solid var(--border); }
.chapter-rail, .stage-pane, .detail-pane { min-width: 0; overflow: hidden; }
.chapter-rail, .stage-pane { border-right: 1px solid var(--border); }
.section-title { height: 50px; display: flex; align-items: center; justify-content: space-between; padding: 0 16px; border-bottom: 1px solid var(--border); }
.section-title h2 { margin: 0; font-size: 13px; }
.section-title > span { color: var(--text-muted); font-size: 10px; }
.run-status.running { color: var(--warning); }.run-status.completed { color: var(--success); }.run-status.failed { color: var(--danger); }
.chapter-row, .stage-row { width: 100%; border: 0; border-bottom: 1px solid color-mix(in srgb, var(--border) 60%, transparent); background: transparent; color: inherit; text-align: left; cursor: pointer; }
.chapter-row { min-height: 68px; display: grid; grid-template-columns: 34px 1fr 12px; align-items: center; gap: 9px; padding: 8px 15px; }
.chapter-row:hover, .chapter-row.active, .stage-row:hover, .stage-row.active { background: var(--accent-subtle); }
.chapter-number { color: var(--text-muted); font: 600 12px var(--font-mono); }
.chapter-copy, .stage-copy { min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.chapter-copy strong, .stage-copy strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
.chapter-copy small, .stage-copy small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-muted); font-size: 10px; }
.state-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--border-strong); flex: 0 0 auto; }
.state-dot.running { background: var(--warning); box-shadow: 0 0 0 3px color-mix(in srgb, var(--warning) 18%, transparent); animation: pulse 1.2s ease-in-out infinite; }
.state-dot.completed { background: var(--success); }.state-dot.failed { background: var(--danger); }
.stage-pane { overflow-y: auto; }
.stage-list { padding-bottom: 12px; }
.stage-row { min-height: 57px; display: grid; grid-template-columns: 23px 1fr auto; align-items: center; gap: 9px; padding: 7px 15px; }
.stage-state { width: 20px; height: 20px; border: 1px solid var(--border); border-radius: 50%; display: grid; place-items: center; color: var(--success); }
.stage-state svg { width: 12px; height: 12px; }.stage-state.running span { width: 7px; height: 7px; background: var(--warning); border-radius: 50%; animation: pulse 1.2s ease-in-out infinite; }.stage-state.failed { color: var(--danger); }
.stage-row time { color: var(--text-muted); font: 10px var(--font-mono); }
.detail-pane { display: flex; flex-direction: column; }
.detail-tabs { height: 50px; display: flex; align-items: end; gap: 20px; padding: 0 20px; border-bottom: 1px solid var(--border); }
.detail-tabs button { height: 100%; padding: 0 2px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--text-muted); cursor: pointer; font-weight: 600; }
.detail-tabs button.active { color: var(--accent); border-bottom-color: var(--accent); }
.detail-content, .sample-content { flex: 1; overflow: auto; padding: 22px; }
.detail-heading { display: flex; align-items: center; gap: 12px; padding-bottom: 20px; border-bottom: 1px solid var(--border); }
.detail-heading h2 { margin: 0 0 4px; font-size: 17px; }.detail-heading p { margin: 0; color: var(--text-muted); font: 10px var(--font-mono); }
.detail-stats { display: grid; grid-template-columns: repeat(3, 1fr); margin: 0; border-bottom: 1px solid var(--border); }
.detail-stats div { padding: 16px 12px 16px 0; }.detail-stats dt { color: var(--text-muted); font-size: 10px; }.detail-stats dd { margin: 5px 0 0; font: 600 13px var(--font-mono); }
.error-block { margin-top: 18px; padding: 12px; border-left: 3px solid var(--danger); background: color-mix(in srgb, var(--danger) 7%, transparent); color: var(--danger); font-size: 12px; line-height: 1.6; }
.dependency-block { margin-top: 18px; }.dependency-block span { color: var(--text-muted); font-size: 10px; }.dependency-block p { margin: 6px 0; font: 11px var(--font-mono); }
.sample-content header { padding-bottom: 18px; border-bottom: 1px solid var(--border); }.sample-content header span { color: var(--accent); font-size: 10px; }.sample-content h2 { margin: 5px 0 0; font: 700 20px var(--font-serif); }
.sample-content article { padding: 18px 4px 60px; white-space: pre-wrap; font: 15px/1.85 var(--font-serif); }
.empty-state { min-height: 320px; display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--text-muted); gap: 10px; }.empty-state.compact { min-height: 240px; }.empty-seal { width: 46px; height: 46px; display: grid; place-items: center; border: 2px solid var(--border-strong); color: var(--border-strong); font: 700 22px var(--font-serif); }
.spike-footer { min-height: 36px; display: flex; align-items: center; gap: 16px; color: var(--text-muted); font-size: 10px; }.spike-footer code { margin-left: auto; font-size: 10px; }.footer-error { color: var(--danger); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@keyframes pulse { 50% { opacity: .35; } }
@media (max-width: 1250px) { .spike-page { padding-left: 22px; padding-right: 22px; }.metric-band { grid-template-columns: repeat(4, 1fr); }.metric:nth-child(5) { border-left: 0; }.experiment-grid { height: auto; grid-template-columns: 210px 1fr; }.detail-pane { grid-column: 1 / -1; min-height: 440px; border-top: 1px solid var(--border); }.model-strip { flex-wrap: wrap; padding: 8px 0; } }
</style>
