import { computeClosure } from './findingClosure'
import type { GrillScope } from './grillLoop'

export const SKILL_REPORT_SCHEMA_VERSION = 1
export const SKILL_REPORT_INDEX_FILE = 'books/skill_report_index.json'

export type ProgramGateName = 'maskLeak' | 'chapterPace' | 'motivationAudit' | 'plotLine' | 'emotionAudit' | 'emotionFlatline' | 'consistencyAudit' | 'chapterStructure'

export interface SkillGateTelemetry {
  checks: number
  triggeredChecks: number
  findings: number
  failures: number
}

export interface SkillTelemetry {
  programGates: Record<ProgramGateName, SkillGateTelemetry>
  readerReview: SkillGateTelemetry
}

export interface SkillChapterInput {
  content: string
}

export interface GrillMetricInput {
  scope: GrillScope
  rounds: number
  repairs: number
  converged: boolean
  unresolvedTotal: number
  findingsByRound?: number[]
  /** 首轮问题原文；缺失（旧存档）时闭环率报 null，不给错数 */
  firstRoundIssues?: string[]
  /** 末轮仍在的问题原文 */
  latestIssues?: string[]
}

interface MetricReference {
  min: number
  max: number
  tolerance: number
  label: string
  unit: string
}

export interface StyleMetric extends MetricReference {
  actual: number
  score: number
}

export interface StyleFingerprintReport {
  sentenceMedian: StyleMetric
  paragraphMedian: StyleMetric
  dialogueParagraphRatio: StyleMetric
  separatorDensity: StyleMetric
  overallScore: number
  sentenceCount: number
  paragraphCount: number
  shortSentenceRatio: number
  longSentenceRatio: number
  longParagraphRatio: number
}

export interface ProgramGateReport extends SkillGateTelemetry {
  successfulChecks: number
  coverageRate: number | null
  triggerRate: number | null
  findingsPerCheck: number | null
}

export interface GrillEffectReport {
  assessments: number
  observedAssessments: number
  repairs: number
  initialFindings: number
  findingObservations: number
  findingRoundRate: number | null
  unresolved: number
  closureRate: number | null
  /** 末轮仍挂着的问题数（含新提的）——"还欠着多少"，与闭环率是两件事 */
  residualFindings: number
  convergedScopes: number
  scopeCount: number
}

export interface ReaderReviewReport {
  attempts: number
  reviews: number
  rejections: number
  failures: number
  rejectionRate: number | null
  status: 'collected' | 'not-collected'
  note?: string
}

export interface SkillRegressionAlert {
  metric: string
  label: string
  values: [number, number, number]
  message: string
}

export interface SkillReport {
  schemaVersion: number
  bookId: string
  title: string
  appVersion: string
  generatedAt: string
  chapterCount: number
  characterCount: number
  styleFingerprint: StyleFingerprintReport
  programGates: Record<ProgramGateName, ProgramGateReport>
  grill: GrillEffectReport
  readerReview: ReaderReviewReport
  scores: Record<string, number | null>
  alerts: SkillRegressionAlert[]
  limitations: string[]
}

export interface SkillReportIndexEntry {
  bookId: string
  title: string
  generatedAt: string
  reportFile: string
  scores: Record<string, number | null>
}

export interface SkillReportIndexParseResult {
  entries: SkillReportIndexEntry[]
  canWrite: boolean
  warning?: string
}

const ZERO_GATE: SkillGateTelemetry = { checks: 0, triggeredChecks: 0, findings: 0, failures: 0 }

const STYLE_REFERENCE: Record<keyof Pick<StyleFingerprintReport, 'sentenceMedian' | 'paragraphMedian' | 'dialogueParagraphRatio' | 'separatorDensity'>, MetricReference> = {
  sentenceMedian: { min: 22, max: 23, tolerance: 18, label: '句长中位', unit: '字' },
  paragraphMedian: { min: 34, max: 36, tolerance: 50, label: '段长中位', unit: '字' },
  dialogueParagraphRatio: { min: 0.23, max: 0.32, tolerance: 0.23, label: '对白段占比', unit: '比例' },
  // 现有全量画像只记录到约 0.13%。给出窄容差带，避免把“完全不用分隔符”误判成满分。
  separatorDensity: { min: 0.0003, max: 0.003, tolerance: 0.01, label: '分隔符密度', unit: '比例' }
}

const SCORE_LABELS: Record<string, string> = {
  styleFingerprint: '文风指纹吻合度',
  maskLeakClean: '遮罩泄露洁净度',
  chapterPaceClean: '章节节奏洁净度',
  motivationAuditClean: '人物动机洁净度',
  plotLineClean: '明暗线结构洁净度',
  emotionAuditClean: '情绪落点兑现度',
  emotionFlatlineClean: '情绪节奏洁净度',
  consistencyAuditClean: '章内一致性洁净度',
  grillClosure: '拷问修订闭环率',
  readerAcceptance: '试读审读通过率'
}

export function createSkillTelemetry(): SkillTelemetry {
  return {
    programGates: {
      maskLeak: { ...ZERO_GATE },
      chapterPace: { ...ZERO_GATE },
      motivationAudit: { ...ZERO_GATE },
      plotLine: { ...ZERO_GATE },
      emotionAudit: { ...ZERO_GATE },
      emotionFlatline: { ...ZERO_GATE },
      consistencyAudit: { ...ZERO_GATE },
      chapterStructure: { ...ZERO_GATE }
    },
    readerReview: { ...ZERO_GATE }
  }
}

function nonNegative(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0
}

function normalizeGate(value: unknown): SkillGateTelemetry {
  const raw = value && typeof value === 'object' ? value as Partial<SkillGateTelemetry> : {}
  return {
    checks: nonNegative(raw.checks),
    triggeredChecks: nonNegative(raw.triggeredChecks),
    findings: nonNegative(raw.findings),
    failures: nonNegative(raw.failures)
  }
}

export function normalizeSkillTelemetry(value: unknown): SkillTelemetry {
  const raw = value && typeof value === 'object' ? value as Partial<SkillTelemetry> : {}
  const gates = raw.programGates && typeof raw.programGates === 'object' ? raw.programGates : {} as SkillTelemetry['programGates']
  return {
    programGates: {
      maskLeak: normalizeGate(gates.maskLeak),
      chapterPace: normalizeGate(gates.chapterPace),
      motivationAudit: normalizeGate(gates.motivationAudit),
      plotLine: normalizeGate(gates.plotLine),
      emotionAudit: normalizeGate(gates.emotionAudit),
      emotionFlatline: normalizeGate(gates.emotionFlatline),
      consistencyAudit: normalizeGate(gates.consistencyAudit),
      chapterStructure: normalizeGate(gates.chapterStructure)
    },
    readerReview: normalizeGate(raw.readerReview)
  }
}

export function recordProgramGate(
  telemetry: SkillTelemetry,
  gate: ProgramGateName,
  findings: number,
  failed = false
): SkillTelemetry {
  const normalized = normalizeSkillTelemetry(telemetry)
  const previous = normalized.programGates[gate]
  const count = nonNegative(findings)
  return {
    ...normalized,
    programGates: {
      ...normalized.programGates,
      [gate]: {
        checks: previous.checks + 1,
        triggeredChecks: previous.triggeredChecks + (count > 0 ? 1 : 0),
        findings: previous.findings + count,
        failures: previous.failures + (failed ? 1 : 0)
      }
    }
  }
}

export function recordReaderReview(telemetry: SkillTelemetry, rejected: boolean, failed = false): SkillTelemetry {
  const normalized = normalizeSkillTelemetry(telemetry)
  const previous = normalized.readerReview
  return {
    ...normalized,
    readerReview: {
      checks: previous.checks + 1,
      triggeredChecks: previous.triggeredChecks + (rejected ? 1 : 0),
      findings: previous.findings + (rejected ? 1 : 0),
      failures: previous.failures + (failed ? 1 : 0)
    }
  }
}

function median(values: number[]): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length * 0.5)]
}

function ratio(numerator: number, denominator: number): number {
  return denominator > 0 ? numerator / denominator : 0
}

function round(value: number, digits = 4): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function scoreMetric(actual: number, reference: MetricReference): StyleMetric {
  const distance = actual < reference.min
    ? reference.min - actual
    : actual > reference.max ? actual - reference.max : 0
  const score = Math.max(0, 100 - (distance / reference.tolerance) * 100)
  return { ...reference, actual: round(actual), score: round(score, 1) }
}

function isSeparatorParagraph(paragraph: string): boolean {
  const compact = paragraph.replace(/\s+/g, '')
  return /^(?:[*＊]{3,}|[-—_=~·•]{3,})$/.test(compact)
}

export function analyzeStyleFingerprint(chapters: readonly SkillChapterInput[]): StyleFingerprintReport {
  const paragraphs: string[] = []
  const sentenceLengths: number[] = []
  for (const chapter of chapters) {
    const content = chapter.content || ''
    paragraphs.push(...content.split('\n').map(line => line.trim()).filter(Boolean))
    sentenceLengths.push(...content.split(/[。！？!?\n]+/).map(sentence => sentence.trim()).filter(Boolean).map(sentence => sentence.length))
  }
  const paragraphLengths = paragraphs.map(paragraph => paragraph.length)
  const dialogueParagraphs = paragraphs.filter(paragraph => /^[“「『"]/.test(paragraph)).length
  const separators = paragraphs.filter(isSeparatorParagraph).length
  const style = {
    sentenceMedian: scoreMetric(median(sentenceLengths), STYLE_REFERENCE.sentenceMedian),
    paragraphMedian: scoreMetric(median(paragraphLengths), STYLE_REFERENCE.paragraphMedian),
    dialogueParagraphRatio: scoreMetric(ratio(dialogueParagraphs, paragraphs.length), STYLE_REFERENCE.dialogueParagraphRatio),
    separatorDensity: scoreMetric(ratio(separators, paragraphs.length), STYLE_REFERENCE.separatorDensity)
  }
  const overallScore = round(Object.values(style).reduce((sum, metric) => sum + metric.score, 0) / Object.keys(style).length, 1)
  return {
    ...style,
    overallScore,
    sentenceCount: sentenceLengths.length,
    paragraphCount: paragraphs.length,
    shortSentenceRatio: round(ratio(sentenceLengths.filter(length => length <= 15).length, sentenceLengths.length)),
    longSentenceRatio: round(ratio(sentenceLengths.filter(length => length > 40).length, sentenceLengths.length)),
    longParagraphRatio: round(ratio(paragraphLengths.filter(length => length > 100).length, paragraphLengths.length))
  }
}

function gateReport(input: SkillGateTelemetry): ProgramGateReport {
  const successfulChecks = Math.max(0, input.checks - input.failures)
  return {
    ...input,
    successfulChecks,
    coverageRate: input.checks > 0 ? round(successfulChecks / input.checks) : null,
    triggerRate: successfulChecks > 0 ? round(input.triggeredChecks / successfulChecks) : null,
    findingsPerCheck: successfulChecks > 0 ? round(input.findings / successfulChecks) : null
  }
}

/**
 * 按问题身份算闭环率：把各 scope 的首轮问题与末轮问题配对，看有几条被改掉。
 * 任一 scope 缺少问题原文（旧存档）就整体报 null——不拿半份数据凑一个数。
 */
function closureFromTexts(inputs: readonly GrillMetricInput[]): number | null {
  const usable = inputs.filter(i => Array.isArray(i.firstRoundIssues))
  if (!usable.length) return null
  let initial = 0
  let closed = 0
  for (const input of usable) {
    const r = computeClosure(input.firstRoundIssues || [], input.latestIssues || [])
    initial += r.initial
    closed += r.closed
  }
  return initial === 0 ? 1 : round(closed / initial)
}

function buildGrillReport(inputs: readonly GrillMetricInput[]): GrillEffectReport {
  const assessments = inputs.reduce((sum, input) => sum + nonNegative(input.rounds), 0)
  const repairs = inputs.reduce((sum, input) => sum + nonNegative(input.repairs), 0)
  const findingsByRound = inputs.flatMap(input => Array.isArray(input.findingsByRound) ? input.findingsByRound.map(nonNegative) : [])
  const initialFindings = inputs.reduce((sum, input) => {
    if (!Array.isArray(input.findingsByRound) || input.findingsByRound.length === 0) return sum
    return sum + nonNegative(input.findingsByRound[0])
  }, 0)
  const findingObservations = findingsByRound.reduce((sum, count) => sum + count, 0)
  const unresolved = inputs.reduce((sum, input) => sum + nonNegative(input.unresolvedTotal), 0)
  const findingRounds = findingsByRound.filter(count => count > 0).length
  const observedAssessments = findingsByRound.length
  return {
    assessments,
    observedAssessments,
    repairs,
    initialFindings,
    findingObservations,
    findingRoundRate: observedAssessments > 0 ? round(findingRounds / observedAssessments) : null,
    unresolved,
    // 闭环率按**问题身份**配对：首轮的每一条，末轮还在不在。
    //
    // 原来是 (首轮数 − 末轮数) / 首轮数——而末轮那些多半是拷问官对**修订稿**提的
    // **新**问题，分子在拿橘子减苹果。v54 实测 canon 首轮 8/末轮 7，报出 9.1%，
    // 而末轮 7 条全是新批评；v53 的 [14,11,0] 末轮恰好为 0 就报 100%。
    // 这指标只在批评者碰巧最后无话可说时才好看——对开放式文学批评者，那是运气。
    //
    // 没有问题原文的旧存档一律报 null：宁可没有数字，也不要一个错数字。
    closureRate: closureFromTexts(inputs),
    /** 末轮仍挂着的问题数（含新提的）——"还欠着多少"，与闭环率是两件事 */
    residualFindings: unresolved,
    convergedScopes: inputs.filter(input => input.converged).length,
    scopeCount: inputs.length
  }
}

function qualityFromGate(report: ProgramGateReport): number | null {
  return report.triggerRate === null ? null : round((1 - report.triggerRate) * 100, 1)
}

export function buildSkillReport(input: {
  bookId: string
  title: string
  appVersion: string
  generatedAt?: string
  chapters: readonly SkillChapterInput[]
  telemetry: SkillTelemetry
  grillReports: readonly GrillMetricInput[]
}): SkillReport {
  const telemetry = normalizeSkillTelemetry(input.telemetry)
  const styleFingerprint = analyzeStyleFingerprint(input.chapters)
  const programGates = {
    maskLeak: gateReport(telemetry.programGates.maskLeak),
    chapterPace: gateReport(telemetry.programGates.chapterPace),
    motivationAudit: gateReport(telemetry.programGates.motivationAudit),
    plotLine: gateReport(telemetry.programGates.plotLine),
    emotionAudit: gateReport(telemetry.programGates.emotionAudit),
    emotionFlatline: gateReport(telemetry.programGates.emotionFlatline),
    consistencyAudit: gateReport(telemetry.programGates.consistencyAudit),
    chapterStructure: gateReport(telemetry.programGates.chapterStructure)
  }
  const grill = buildGrillReport(input.grillReports)
  const successfulReaderReviews = Math.max(0, telemetry.readerReview.checks - telemetry.readerReview.failures)
  const readerReview: ReaderReviewReport = successfulReaderReviews > 0
    ? {
        attempts: telemetry.readerReview.checks,
        reviews: successfulReaderReviews,
        rejections: telemetry.readerReview.triggeredChecks,
        failures: telemetry.readerReview.failures,
        rejectionRate: round(telemetry.readerReview.triggeredChecks / successfulReaderReviews),
        status: 'collected',
        ...(telemetry.readerReview.failures > 0
          ? { note: `${telemetry.readerReview.failures} 次试读/审读调用失败，未计入打回率分母。` }
          : {})
      }
    : {
        attempts: telemetry.readerReview.checks,
        reviews: 0,
        rejections: 0,
        failures: telemetry.readerReview.failures,
        rejectionRate: null,
        status: 'not-collected',
        note: telemetry.readerReview.checks > 0
          ? '试读/审读尝试全部失败，没有可计数样本，不能把缺失数据记作 0%。'
          : '正式写书管线尚未接入可计数的试读/审读打回事件，不能把缺失数据记作 0%。'
      }
  const scores: Record<string, number | null> = {
    styleFingerprint: styleFingerprint.overallScore,
    maskLeakClean: qualityFromGate(programGates.maskLeak),
    chapterPaceClean: qualityFromGate(programGates.chapterPace),
    motivationAuditClean: qualityFromGate(programGates.motivationAudit),
    plotLineClean: qualityFromGate(programGates.plotLine),
    emotionAuditClean: qualityFromGate(programGates.emotionAudit),
    emotionFlatlineClean: qualityFromGate(programGates.emotionFlatline),
    consistencyAuditClean: qualityFromGate(programGates.consistencyAudit),
    grillClosure: grill.closureRate === null ? null : round(grill.closureRate * 100, 1),
    readerAcceptance: readerReview.rejectionRate === null ? null : round((1 - readerReview.rejectionRate) * 100, 1)
  }
  const limitations = [
    '程序闸洁净度按成功检查中的未触发比例计算；检查失败会降低覆盖率，不会被算作内容通过。'
  ]
  if (readerReview.note) limitations.push(readerReview.note)
  if (grill.observedAssessments < grill.assessments) {
    limitations.push('部分旧拷问记录没有逐轮发现数，相关发现率与闭环率只基于可观测轮次。')
  }
  return {
    schemaVersion: SKILL_REPORT_SCHEMA_VERSION,
    bookId: input.bookId,
    title: input.title,
    appVersion: input.appVersion,
    generatedAt: input.generatedAt || new Date().toISOString(),
    chapterCount: input.chapters.length,
    characterCount: input.chapters.reduce((sum, chapter) => sum + (chapter.content || '').length, 0),
    styleFingerprint,
    programGates,
    grill,
    readerReview,
    scores,
    alerts: [],
    limitations
  }
}

export function detectSkillRegressions(
  history: readonly SkillReportIndexEntry[],
  current: SkillReport,
  minimumDrop = 2
): SkillRegressionAlert[] {
  const previousBooks = history.filter(entry => entry.bookId !== current.bookId)
  if (previousBooks.length < 2) return []
  const older = previousBooks[previousBooks.length - 2]
  const previous = previousBooks[previousBooks.length - 1]
  const alerts: SkillRegressionAlert[] = []
  for (const [metric, currentValue] of Object.entries(current.scores)) {
    const olderValue = older.scores[metric]
    const previousValue = previous.scores[metric]
    if (typeof currentValue !== 'number' || typeof olderValue !== 'number' || typeof previousValue !== 'number') continue
    if (previousValue <= olderValue - minimumDrop && currentValue <= previousValue - minimumDrop) {
      const label = SCORE_LABELS[metric] || metric
      alerts.push({
        metric,
        label,
        values: [olderValue, previousValue, currentValue],
        message: `该修技能了：${label}连续两本恶化（${olderValue} → ${previousValue} → ${currentValue}）`
      })
    }
  }
  return alerts
}

export function attachSkillRegressionAlerts(report: SkillReport, history: readonly SkillReportIndexEntry[]): SkillReport {
  return { ...report, alerts: detectSkillRegressions(history, report) }
}

export function toSkillReportIndexEntry(report: SkillReport, reportFile: string): SkillReportIndexEntry {
  return {
    bookId: report.bookId,
    title: report.title,
    generatedAt: report.generatedAt,
    reportFile,
    scores: { ...report.scores }
  }
}

export function upsertSkillReportIndex(
  history: readonly SkillReportIndexEntry[],
  entry: SkillReportIndexEntry
): SkillReportIndexEntry[] {
  return [...history.filter(item => item.bookId !== entry.bookId), entry]
    .sort((a, b) => a.generatedAt.localeCompare(b.generatedAt))
}

function isSkillReportIndexEntry(value: unknown): value is SkillReportIndexEntry {
  if (!value || typeof value !== 'object') return false
  const entry = value as Partial<SkillReportIndexEntry>
  return typeof entry.bookId === 'string'
    && typeof entry.title === 'string'
    && typeof entry.generatedAt === 'string'
    && typeof entry.reportFile === 'string'
    && Boolean(entry.scores && typeof entry.scores === 'object' && !Array.isArray(entry.scores))
}

export function parseSkillReportIndex(raw: string): SkillReportIndexParseResult {
  if (!raw.trim() || raw.trim() === '{}') return { entries: [], canWrite: true }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { entries: [], canWrite: false, warning: '技能报告趋势索引不是合法 JSON，已保留原文件且跳过本次索引写入。' }
  }
  if (!Array.isArray(parsed)) {
    return { entries: [], canWrite: false, warning: '技能报告趋势索引不是数组，已保留原文件且跳过本次索引写入。' }
  }
  const entries = parsed.filter(isSkillReportIndexEntry)
  if (entries.length !== parsed.length) {
    return { entries, canWrite: false, warning: '技能报告趋势索引含有无法识别的记录，已保留原文件且跳过本次索引写入。' }
  }
  return { entries, canWrite: true }
}

export function formatSkillReportSummary(report: {
  readonly styleFingerprint: { readonly overallScore: number }
  readonly programGates: Readonly<Record<ProgramGateName, Readonly<ProgramGateReport>>>
  readonly grill: { readonly closureRate: number | null }
  readonly readerReview: { readonly rejectionRate: number | null }
  readonly alerts: readonly { readonly message: string }[]
}): string {
  const gateHits = Object.entries(report.programGates)
    .map(([name, gate]) => `${SCORE_LABELS[`${name}Clean`] || name} ${gate.findings} 项/${gate.checks} 次检查`)
    .join('；')
  const grill = report.grill.closureRate === null ? '未采集' : `${Math.round(report.grill.closureRate * 100)}%`
  const reader = report.readerReview.rejectionRate === null ? '未采集（不冒充 0%）' : `${Math.round(report.readerReview.rejectionRate * 100)}%`
  const alert = report.alerts.length ? `\n${report.alerts.map(item => item.message).join('；')}` : ''
  return `技能效果：文风指纹 ${report.styleFingerprint.overallScore} 分；程序闸 ${gateHits}；拷问闭环 ${grill}；试读打回 ${reader}。${alert}`
}
