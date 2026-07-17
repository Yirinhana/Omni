import { BookCommitQueue } from '@/runtime/books/bookCommitQueue'
import type { TaskExecutionResult } from '@/runtime/subagents/types'
import type { ChapterDagReport, SpikeStageRecord } from './chapterSpikeDag'
import {
  normalizeSpikeAssets,
  runSpikeChapter,
  type RunSpikeChapterOptions,
  type SpikeBookAssets,
  type SpikeChapterRunResult,
  type SpikeRunIdentity,
  type SpikeTaskExecutor
} from './spikeChapterRunner'
import { SPIKE_SAMPLE_BOOK, requireChapter } from './spikeSample'
import type { SpikeBookCommitStore, SpikeFileStorage } from './spikeBookCommitStore'
import { telemetryFromTaskResult } from './spikeMetrics'

export interface SpikeExperimentChapterRecord {
  chapterIndex: number
  title: string
  coverage: string
  status: 'completed' | 'failed' | 'already-committed'
  report?: ChapterDagReport
  taskLedgers?: Record<string, TaskExecutionResult<unknown>>
  error?: string
}

export interface SpikeExperimentSummary {
  requestedChapters: number
  completedChapters: number
  failedChapters: number
  structuredTasks: number
  firstPassSuccessRate: number
  syntaxRepairRate: number
  semanticRetryRate: number
  fallbackCount: number
  inputTokens: number
  outputTokens: number
  costCny: number | null
  totalDurationMs: number
  criticalPathMs: number
  averageFirstTokenMs: number | null
  p95FirstTokenMs: number | null
}

export interface SpikeExperimentReport {
  schemaVersion: 1
  kind: 'novgen-slice-0.5-real-model-risk-spike'
  sampleBook: { id: string; title: string }
  identity: SpikeRunIdentity
  status: 'running' | 'completed' | 'failed' | 'cancelled'
  startedAt: string
  finishedAt?: string
  reportJsonPath: string
  reportMarkdownPath: string
  modelPolicy: {
    deepseek: 'deepseek-v4-flash'
    qianqiu: 'MiniMax-M3'
    minimaxFallback: 'MiniMax-M2.7'
  }
  costAccounting: {
    kind: 'estimated-rates' | 'provider-usage-unavailable'
    note: string
  }
  chapters: SpikeExperimentChapterRecord[]
  summary: SpikeExperimentSummary
  guarantees: string[]
}

export interface SpikeExperimentProgress {
  chapterIndex: number
  stage?: SpikeStageRecord
  message: string
}

export interface RunSpikeExperimentOptions {
  identity: SpikeRunIdentity
  runtime: SpikeTaskExecutor
  store: SpikeBookCommitStore<SpikeBookAssets>
  files: SpikeFileStorage
  chapterIndices?: number[]
  maxConcurrency?: number
  signal?: AbortSignal
  now?: () => string
  onProgress?: (progress: SpikeExperimentProgress) => void
  onReport?: (snapshot: SpikeExperimentReport) => void
  estimateCostCny?: RunSpikeChapterOptions['estimateCostCny']
  costAccounting?: SpikeExperimentReport['costAccounting']
  runChapter?: typeof runSpikeChapter
}

export async function runSpikeExperiment(options: RunSpikeExperimentOptions): Promise<SpikeExperimentReport> {
  assertSafeId(options.identity.runId, 'runId')
  assertSafeId(options.identity.bookId, 'bookId')
  const now = options.now ?? (() => new Date().toISOString())
  const chapterIndices = normalizeChapterIndices(options.chapterIndices)
  const reportJsonPath = `novgen_spike/runs/${options.identity.runId}/report.json`
  const reportMarkdownPath = `novgen_spike/runs/${options.identity.runId}/report.md`
  const report: SpikeExperimentReport = {
    schemaVersion: 1,
    kind: 'novgen-slice-0.5-real-model-risk-spike',
    sampleBook: { id: SPIKE_SAMPLE_BOOK.id, title: SPIKE_SAMPLE_BOOK.title },
    identity: { ...options.identity },
    status: 'running',
    startedAt: now(),
    reportJsonPath,
    reportMarkdownPath,
    modelPolicy: {
      deepseek: 'deepseek-v4-flash',
      qianqiu: 'MiniMax-M3',
      minimaxFallback: 'MiniMax-M2.7'
    },
    costAccounting: options.costAccounting ?? {
      kind: 'provider-usage-unavailable',
      note: '供应商流式响应未返回账单金额；token 为字符估算值（约 1.5 字符/token），费用不以 0 元冒充实付值。'
    },
    chapters: [],
    summary: emptySummary(chapterIndices.length),
    guarantees: [
      '所有模型结果先通过结构化契约，不由程序补造缺失语义。',
      '角色侍从只接收角色私有知识包，不接收终局簿、未来章或他人私念。',
      '每个 task attempt 使用独立 streamId；取消与迟到结果按任务隔离。',
      '同书提交串行，正文、审查资产、版本与回执通过单一可见状态原子切换。',
      '最多两次定向返修；每轮后重新经过机械、序监、监制与砚秋门禁，末轮仍不通过则熔断。',
      '正文具体主张经写作方申报与凭证官双侧记账，程序逐条核对来源；新发明须经砚秋显式采纳。'
    ]
  }

  const initial = await options.store.initializeBook({
    bookId: options.identity.bookId,
    activeRunId: options.identity.runId,
    version: 0,
    lockVersion: options.identity.lockVersion,
    instructionVersion: options.identity.instructionVersion
  })
  assertIdentityMatches(options.identity, initial.snapshot)
  const queue = new BookCommitQueue(options.store)
  const executeChapter = options.runChapter ?? runSpikeChapter

  await persistReport(options.files, report)
  emitReportSnapshot(options, report)
  for (const chapterIndex of chapterIndices) {
    const contract = requireChapter(chapterIndex)
    if (options.signal?.aborted) {
      report.status = 'cancelled'
      break
    }

    const state = await options.store.readBookState(options.identity.bookId)
    const existing = state?.assets?.chapters.find(item => item.chapterIndex === chapterIndex)
    if (existing) {
      report.chapters.push({
        chapterIndex,
        title: contract.title,
        coverage: contract.coverage,
        status: 'already-committed'
      })
      options.onProgress?.({ chapterIndex, message: `第 ${chapterIndex} 章已有原子提交回执，跳过重复生成` })
      report.summary = summarize(report)
      await persistReport(options.files, report)
      emitReportSnapshot(options, report)
      continue
    }

    const normalizedAssets = normalizeSpikeAssets(state?.assets ?? null)
    const prior = toPriorChapters(normalizedAssets)
    options.onProgress?.({ chapterIndex, message: `开始第 ${chapterIndex} 章：${contract.title}` })
    try {
      const result = await executeChapter({
        chapterIndex,
        identity: options.identity,
        prior,
        runtime: options.runtime,
        store: options.store,
        commitQueue: queue,
        approvedInventions: normalizedAssets?.approvedInventions ?? [],
        signal: options.signal,
        estimateCostCny: options.estimateCostCny,
        dag: {
          maxConcurrency: options.maxConcurrency ?? 6,
          onStageChange: stage => options.onProgress?.({
            chapterIndex,
            stage,
            message: `${stage.label}：${stage.status}`
          })
        }
      })
      const status = result.report.status === 'completed' ? 'completed' : 'failed'
      report.chapters.push({
        chapterIndex,
        title: contract.title,
        coverage: contract.coverage,
        status,
        report: result.report,
        taskLedgers: result.taskLedgers,
        error: result.report.stages.find(stage => stage.status === 'failed')?.error
      })
      if (status === 'failed') {
        report.status = options.signal?.aborted ? 'cancelled' : 'failed'
      }
    } catch (error) {
      report.chapters.push({
        chapterIndex,
        title: contract.title,
        coverage: contract.coverage,
        status: 'failed',
        error: String(error)
      })
      report.status = options.signal?.aborted ? 'cancelled' : 'failed'
    }

    report.summary = summarize(report)
    await persistReport(options.files, report)
    emitReportSnapshot(options, report)
    if (report.status === 'failed' || report.status === 'cancelled') break
  }

  if (report.status === 'running') report.status = 'completed'
  report.finishedAt = now()
  report.summary = summarize(report)
  await persistReport(options.files, report)
  emitReportSnapshot(options, report)
  return report
}

function emitReportSnapshot(options: RunSpikeExperimentOptions, report: SpikeExperimentReport): void {
  options.onReport?.(structuredClone(report))
}

async function persistReport(files: SpikeFileStorage, report: SpikeExperimentReport): Promise<void> {
  await files.write(report.reportJsonPath, JSON.stringify(report, null, 2))
  await files.write(report.reportMarkdownPath, renderMarkdownReport(report))
}

export function renderMarkdownReport(report: SpikeExperimentReport): string {
  const summary = report.summary
  const lines = [
    `# NovGen Slice 0.5 风险验证报告`,
    '',
    `- 运行：\`${report.identity.runId}\``,
    `- 样书：《${report.sampleBook.title}》`,
    `- 状态：${report.status}`,
    `- 开始：${report.startedAt}`,
    `- 结束：${report.finishedAt ?? '运行中'}`,
    `- 模型：DeepSeek ${report.modelPolicy.deepseek}；砚秋 ${report.modelPolicy.qianqiu}；降级 ${report.modelPolicy.minimaxFallback}`,
    '',
    '## 汇总',
    '',
    `- 章节：${summary.completedChapters}/${summary.requestedChapters} 完成，${summary.failedChapters} 失败`,
    `- 结构化首轮成功率：${percent(summary.firstPassSuccessRate)}`,
    `- 语法修复率：${percent(summary.syntaxRepairRate)}`,
    `- 语义重试率：${percent(summary.semanticRetryRate)}`,
    `- 降级次数：${summary.fallbackCount}`,
    `- Token：输入 ${summary.inputTokens} / 输出 ${summary.outputTokens}`,
    `- 费用记录：${summary.costCny === null ? '供应商未返回账单金额' : `¥${summary.costCny.toFixed(6)}`}（${report.costAccounting.note}）`,
    `- 平均首 token：${duration(summary.averageFirstTokenMs)}；P95：${duration(summary.p95FirstTokenMs)}`,
    `- 总耗时：${duration(summary.totalDurationMs)}；章节关键路径合计：${duration(summary.criticalPathMs)}`,
    ...extrapolationLines(summary),
    '',
    '## 章节',
    ''
  ]
  for (const chapter of report.chapters) {
    const totals = chapter.report?.totals
    lines.push(`### 第 ${chapter.chapterIndex} 章 ${chapter.title}`)
    lines.push('')
    lines.push(`- 覆盖：${chapter.coverage}`)
    lines.push(`- 状态：${chapter.status}`)
    if (totals) {
      lines.push(`- 尝试：${totals.attemptCount}；输入/输出：${totals.inputTokens}/${totals.outputTokens}`)
      lines.push(`- 耗时：${duration(totals.totalDurationMs)}；关键路径：${duration(totals.criticalPathMs)}`)
    }
    if (chapter.error) lines.push(`- 失败：${chapter.error}`)
    lines.push('')
  }
  lines.push('## 可靠性约束', '')
  for (const guarantee of report.guarantees) lines.push(`- ${guarantee}`)
  lines.push('')
  lines.push('> 数字指标只用于诊断；正文是否值得继续读，仍需人工阅读样本裁决。')
  return `${lines.join('\n')}\n`
}

function summarize(report: SpikeExperimentReport): SpikeExperimentSummary {
  const reports = report.chapters.map(item => item.report).filter((item): item is ChapterDagReport => Boolean(item))
  const totals = reports.map(item => item.totals)
  const taskTelemetry = report.chapters.flatMap(item => Object.values(item.taskLedgers ?? {}))
    .map(result => telemetryFromTaskResult(result))
  const hasTaskLedgers = taskTelemetry.length > 0
  const structuredTasks = hasTaskLedgers
    ? sum(taskTelemetry.map(item => item.structuredTaskCount ?? 0))
    : sum(totals.map(item => item.structuredTaskCount))
  const firstTokens = (hasTaskLedgers
    ? taskTelemetry.map(item => item.firstTokenMs)
    : reports.flatMap(item => item.stages).map(stage => stage.firstTokenMs))
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
    .sort((a, b) => a - b)
  return {
    requestedChapters: report.summary.requestedChapters,
    completedChapters: report.chapters.filter(item => item.status === 'completed' || item.status === 'already-committed').length,
    failedChapters: report.chapters.filter(item => item.status === 'failed').length,
    structuredTasks,
    firstPassSuccessRate: ratio(hasTaskLedgers
      ? sum(taskTelemetry.map(item => item.firstPassSuccessCount ?? 0))
      : sum(totals.map(item => item.firstPassSuccessCount)), structuredTasks),
    syntaxRepairRate: ratio(hasTaskLedgers
      ? sum(taskTelemetry.map(item => item.syntaxRepairCount ?? 0))
      : sum(totals.map(item => item.syntaxRepairCount)), structuredTasks),
    semanticRetryRate: ratio(hasTaskLedgers
      ? sum(taskTelemetry.map(item => item.semanticRetryCount ?? 0))
      : sum(totals.map(item => item.semanticRetryCount)), structuredTasks),
    fallbackCount: hasTaskLedgers
      ? sum(taskTelemetry.map(item => item.fallbackCount ?? 0))
      : sum(totals.map(item => item.fallbackCount)),
    inputTokens: hasTaskLedgers
      ? sum(taskTelemetry.map(item => item.inputTokens ?? 0))
      : sum(totals.map(item => item.inputTokens)),
    outputTokens: hasTaskLedgers
      ? sum(taskTelemetry.map(item => item.outputTokens ?? 0))
      : sum(totals.map(item => item.outputTokens)),
    costCny: report.costAccounting.kind === 'provider-usage-unavailable'
      ? null
      : sum(totals.map(item => item.costCny)),
    totalDurationMs: sum(totals.map(item => item.totalDurationMs)),
    criticalPathMs: sum(totals.map(item => item.criticalPathMs)),
    averageFirstTokenMs: firstTokens.length === 0 ? null : Math.round(sum(firstTokens) / firstTokens.length),
    p95FirstTokenMs: percentile(firstTokens, 0.95)
  }
}

function emptySummary(requestedChapters: number): SpikeExperimentSummary {
  return {
    requestedChapters,
    completedChapters: 0,
    failedChapters: 0,
    structuredTasks: 0,
    firstPassSuccessRate: 0,
    syntaxRepairRate: 0,
    semanticRetryRate: 0,
    fallbackCount: 0,
    inputTokens: 0,
    outputTokens: 0,
    costCny: null,
    totalDurationMs: 0,
    criticalPathMs: 0,
    averageFirstTokenMs: null,
    p95FirstTokenMs: null
  }
}

function toPriorChapters(assets: SpikeBookAssets | null): Array<{
  index: number
  title: string
  summary: string
  endingState: string
  tail: string
}> {
  return (assets?.chapters ?? []).map(chapter => ({
    index: chapter.chapterIndex,
    title: chapter.title,
    summary: chapter.finalText.summary,
    endingState: chapter.brief.endingState,
    tail: chapter.finalText.chapter.slice(-500)
  }))
}

function normalizeChapterIndices(indices: number[] | undefined): number[] {
  const values = indices ?? SPIKE_SAMPLE_BOOK.chapters.map(item => item.index)
  const unique = [...new Set(values)]
  if (unique.length === 0 || unique.some(index => !SPIKE_SAMPLE_BOOK.chapters.some(item => item.index === index))) {
    throw new Error('spike chapter indices must reference the fixed sample')
  }
  const sorted = [...unique].sort((a, b) => a - b)
  if (JSON.stringify(unique) !== JSON.stringify(sorted)) throw new Error('spike chapters must run in ascending order')
  return unique
}

function assertIdentityMatches(identity: SpikeRunIdentity, snapshot: {
  activeRunId: string
  lockVersion: number
  instructionVersion: number
}): void {
  if (snapshot.activeRunId !== identity.runId) throw new Error('spike book belongs to another run')
  if (snapshot.lockVersion !== identity.lockVersion) throw new Error('spike lock version changed')
  if (snapshot.instructionVersion !== identity.instructionVersion) throw new Error('spike instruction version changed')
}

function assertSafeId(value: string, label: string): void {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error(`${label} contains unsafe characters`)
}

function ratio(value: number, total: number): number {
  return total === 0 ? 0 : Number((value / total).toFixed(4))
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

function percentile(values: number[], point: number): number | null {
  if (values.length === 0) return null
  return values[Math.min(values.length - 1, Math.max(0, Math.ceil(values.length * point) - 1))]
}

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

const SAMPLE_TARGET_CHAPTERS = 420

function extrapolationLines(summary: SpikeExperimentSummary): string[] {
  if (summary.completedChapters === 0) return []
  const perChapterMs = summary.totalDurationMs / summary.completedChapters
  const perChapterTokens = (summary.inputTokens + summary.outputTokens) / summary.completedChapters
  const hours = (perChapterMs * SAMPLE_TARGET_CHAPTERS / 3_600_000).toFixed(1)
  const totalTokens = Math.round(perChapterTokens * SAMPLE_TARGET_CHAPTERS / 10_000)
  return [
    `- 全书外推（${SAMPLE_TARGET_CHAPTERS} 章，仅供预算参考）：约 ${hours} 小时不间断运行；token 约 ${totalTokens} 万（估算值）`
  ]
}

function duration(value: number | null): string {
  if (value === null) return '无数据'
  if (value < 1_000) return `${value}ms`
  return `${(value / 1_000).toFixed(2)}s`
}
