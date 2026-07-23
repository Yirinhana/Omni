import type { StoryCanon } from './storyCanon'
import { publicIntersectionNote } from './plotLines'

export type IntersectionCheckStatus = 'exposed' | 'missed'

export interface PlotIntersectionTarget {
  key: string
  eventId: string
  segmentId: string
  surface: string
  form: string
  note: string
  readerSees: string
  truth: string
  readerBlind: string
  revealBy?: string
}

export interface ParsedIntersectionCheck {
  key: string
  status: IntersectionCheckStatus
  evidence: string
}

export interface ParsedPrematureReveal {
  eventId: string
  evidence: string
}

export interface ParsedVolumePlotAudit {
  valid: boolean
  checks: ParsedIntersectionCheck[]
  prematureReveals: ParsedPrematureReveal[]
  error?: string
  /** 降级警告（审计员 sloppy 但已容忍）：未知 key 已丢弃 / 证据不可定位未核验 */
  warnings?: string[]
}

export interface PlotIntersectionLedgerEntry {
  key: string
  eventId: string
  segmentId: string
  volumeNumber: number
  status: IntersectionCheckStatus
  evidence: string
  auditedAtChapter: number
  auditedAt: string
}

export interface VolumePlotLineAudit {
  volumeNumber: number
  status: 'passed' | 'failed'
  targetCount: number
  exposedCount: number
  missedCount: number
  prematureRevealCount: number
  deterministicLeakCount: number
  issues: string[]
  auditedAtChapter: number
  updatedAt: string
  /** Auditor 调用/解析未完成；与“正文确实漏埋”的语义失败分开。 */
  executionFailed?: boolean
  /** 跨续跑累计的执行失败次数，防止每次续跑都无限烧模型。 */
  executionAttempts?: number
}

export function shouldRetryVolumeAudit(report: VolumePlotLineAudit | null | undefined, maxAttempts = 3): boolean {
  if (!report) return true
  if (report.executionFailed !== undefined) {
    return report.executionFailed && (report.executionAttempts || 0) < maxAttempts
  }
  // 兼容 G5 之前已落盘的旧报告；新报告不再依赖文案判定。
  return report.issues.some(issue => issue.includes('Auditor 未完成'))
}

interface AuditChapter {
  index: number
  title: string
  summary?: string
  content?: string
}

const compact = (value: unknown, max = 360): string => {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max)}...` : text
}

/** Auditor 可见隐藏侧，但其回填证据落盘前必须去掉 truth/readerBlind 的原文与长分句。 */
export function redactHiddenAuditEvidence(value: unknown, hiddenTexts: readonly string[]): string {
  let text = compact(value)
  const fragments = hiddenTexts.flatMap(hidden => {
    const normalized = String(hidden || '').replace(/\s+/g, ' ').trim()
    if (!normalized) return []
    return [normalized, ...normalized.split(/[，。；！？：]/).map(item => item.trim()).filter(item => item.length >= 6)]
  })
  for (const fragment of [...new Set(fragments)].sort((a, b) => b.length - a.length)) {
    text = text.split(fragment).join('【隐藏侧证据已遮蔽】')
  }
  return compact(text)
}

/** 只接受正文中能逐字定位的短引文，防 Auditor 用自由解释冒充证据或把隐藏推理写入台账。 */
/** 匹配归一化：去空白/引号/标点变体——审计员引证常带轻微改写，逐字匹配必挂（真机 v15 三卷全挂） */
function normalizeForEvidenceMatch(text: string): string {
  return String(text || '')
    .replace(/[\s　]+/g, '')
    .replace(/[「『“”"'’‘”’”」』]/g, '')
    .replace(/[，。！？；：、,.!?;:·…—-]/g, '')
}

function groundedAuditEvidence(value: unknown, sourceText: string): string | null {
  const raw = compact(value)
  if (!raw) return null
  if (!sourceText) return raw
  const quoted = [...raw.matchAll(/[“"'「『]([^”"'」』]{4,220})[”"'」』]/g)].map(match => match[1].trim())
  const afterColon = raw.split(/[：:]/).slice(1).join(':').trim()
  const candidates = [raw, ...quoted, afterColon]
    .map(candidate => candidate.replace(/^第\s*\d+\s*章[^：:]{0,40}[：:]?\s*/, '').trim())
    .filter(candidate => candidate.length >= 4)
    .sort((a, b) => b.length - a.length)
  const verbatim = candidates.find(candidate => sourceText.includes(candidate))
  if (verbatim) return verbatim
  // 归一化模糊匹配：全文归一后包含候选（或其 20 字前缀）即采信，证据仍保留原文形态
  const normalizedSource = normalizeForEvidenceMatch(sourceText)
  return candidates.find(candidate => {
    const n = normalizeForEvidenceMatch(candidate)
    return n.length >= 10 && (normalizedSource.includes(n) || normalizedSource.includes(n.slice(0, 20)))
  }) || null
}

/** 当前卷按 segments 应露头的全部暗线交汇点；隐藏侧仅供 Auditor，不能写入正文 prompt。 */
export function plannedIntersectionsForVolume(
  canon: StoryCanon | null | undefined,
  segmentIds: readonly string[]
): PlotIntersectionTarget[] {
  if (!canon?.darkLine?.length || !segmentIds.length) return []
  const segments = new Set(segmentIds)
  const targets: PlotIntersectionTarget[] = []
  for (const event of canon.darkLine) {
    for (let index = 0; index < (event.intersections || []).length; index++) {
      const intersection = event.intersections[index]
      if (!segments.has(intersection.withSegment)) continue
      targets.push({
        key: `${event.id}::${intersection.withSegment}::${index + 1}`,
        eventId: event.id,
        segmentId: intersection.withSegment,
        surface: event.surface,
        form: intersection.form,
        note: publicIntersectionNote(intersection.note),
        readerSees: event.mask?.readerSees || '',
        truth: event.truth,
        readerBlind: event.mask?.readerBlind || '',
        revealBy: event.revealBy
      })
    }
  }
  return targets
}

/** Auditor 输出必须逐项覆盖本卷计划 key；缺项/重项/越权 eventId 一律判无效，不把“没回”当“没露头”。 */
export function parseVolumePlotAudit(
  value: unknown,
  targets: readonly PlotIntersectionTarget[],
  allowedEventIds: readonly string[],
  hiddenTexts: readonly string[] = [],
  evidenceSource = ''
): ParsedVolumePlotAudit {
  if (!value || typeof value !== 'object') return { valid: false, checks: [], prematureReveals: [], error: '核销结果不是 JSON 对象' }
  const raw = value as Record<string, unknown>
  if (!Array.isArray(raw.checks) || !Array.isArray(raw.prematureReveals)) {
    return { valid: false, checks: [], prematureReveals: [], error: '核销结果缺少 checks/prematureReveals 数组' }
  }
  const expectedKeys = new Set(targets.map(target => target.key))
  const checks: ParsedIntersectionCheck[] = []
  const seen = new Set<string>()
  const warnings: string[] = []
  for (const item of raw.checks) {
    if (!item || typeof item !== 'object') return { valid: false, checks: [], prematureReveals: [], error: 'checks 含非对象条目' }
    const check = item as Record<string, unknown>
    const key = compact(check.key, 160)
    const statusRaw = compact(check.status, 20)
    const status: IntersectionCheckStatus | null = statusRaw === 'exposed' || statusRaw === '露头'
      ? 'exposed'
      : ['missed', '缺失', 'partial', 'partially_exposed', '部分露头', 'not_exposed', 'not_found', 'absent'].includes(statusRaw)
        ? 'missed'
        : null
    const grounded = status === 'missed' ? '本卷正文未找到公开露头证据' : groundedAuditEvidence(check.evidence, evidenceSource)
    const evidence = redactHiddenAuditEvidence(grounded, hiddenTexts)
    // 审计员瞎编 key（真机 v20）：丢弃该条并记警告，不连坐全卷
    if (!expectedKeys.has(key)) { warnings.push(`checks 含未知 key（已丢弃）：${key || '（空 key）'}`); continue }
    if (seen.has(key)) return { valid: false, checks: [], prematureReveals: [], error: `checks 重复 key：${key}` }
    if (!status) return { valid: false, checks: [], prematureReveals: [], error: `checks 状态无效：${key}=${statusRaw || '（空）'}` }
    // 审计员在概述不在引用（模糊匹配也救不回）：状态采信、证据标未核验，不连坐全卷
    if (!evidence) warnings.push(`checks 证据不可定位（未核验，状态仍采信）：${key}`)
    seen.add(key)
    checks.push({ key, status, evidence: evidence || '' })
  }
  if (seen.size !== expectedKeys.size || [...expectedKeys].some(key => !seen.has(key))) {
    return { valid: false, checks: [], prematureReveals: [], error: `checks 未逐项覆盖计划交汇点（${seen.size}/${expectedKeys.size}）` }
  }

  const allowed = new Set(allowedEventIds)
  const prematureReveals: ParsedPrematureReveal[] = []
  const revealSeen = new Set<string>()
  for (const item of raw.prematureReveals) {
    if (!item || typeof item !== 'object') return { valid: false, checks: [], prematureReveals: [], error: 'prematureReveals 含非对象条目' }
    const reveal = item as Record<string, unknown>
    const eventId = compact(reveal.eventId, 120)
    const grounded = groundedAuditEvidence(reveal.evidence, evidenceSource)
    const evidence = redactHiddenAuditEvidence(grounded, hiddenTexts)
    if (!allowed.has(eventId)) {
      return { valid: false, checks: [], prematureReveals: [], error: `提前揭遮引用了未知事件：${eventId || '（空）'}` }
    }
    if (!evidence) { warnings.push(`提前揭遮证据不可定位（已丢弃）：${eventId}`); continue }
    const key = `${eventId}:${evidence}`
    if (revealSeen.has(key)) continue
    revealSeen.add(key)
    prematureReveals.push({ eventId, evidence })
  }
  return { valid: true, checks, prematureReveals, warnings: warnings.length ? warnings : undefined }
}

export function toIntersectionLedgerEntries(
  targets: readonly PlotIntersectionTarget[],
  checks: readonly ParsedIntersectionCheck[],
  volumeNumber: number,
  auditedAtChapter: number,
  auditedAt: string
): PlotIntersectionLedgerEntry[] {
  const targetByKey = new Map(targets.map(target => [target.key, target]))
  return checks.flatMap(check => {
    const target = targetByKey.get(check.key)
    return target ? [{
      key: check.key,
      eventId: target.eventId,
      segmentId: target.segmentId,
      volumeNumber,
      status: check.status,
      evidence: check.evidence,
      auditedAtChapter,
      auditedAt
    }] : []
  })
}

export function mergeIntersectionLedger(
  current: readonly PlotIntersectionLedgerEntry[],
  incoming: readonly PlotIntersectionLedgerEntry[]
): PlotIntersectionLedgerEntry[] {
  if (!incoming.length) return [...current]
  const byKey = new Map(current.map(entry => [entry.key, entry]))
  for (const entry of incoming) byKey.set(entry.key, entry)
  return [...byKey.values()]
}

export function removeVolumeAuditArtifacts(
  ledger: readonly PlotIntersectionLedgerEntry[],
  audits: readonly VolumePlotLineAudit[],
  volumeNumber: number
): { ledger: PlotIntersectionLedgerEntry[]; audits: VolumePlotLineAudit[]; changed: boolean } {
  const nextLedger = ledger.filter(entry => entry.volumeNumber !== volumeNumber)
  const nextAudits = audits.filter(audit => audit.volumeNumber !== volumeNumber)
  return {
    ledger: nextLedger,
    audits: nextAudits,
    changed: nextLedger.length !== ledger.length || nextAudits.length !== audits.length
  }
}

/** 摘要负责定位，正文负责证明；超长时均分正文预算，不能只保留卷首而让卷末成为审计盲区。 */
export function buildVolumeAuditEvidence(chapters: readonly AuditChapter[], maxChars = 600_000): string {
  if (!chapters.length || maxChars <= 0) return ''
  const rows = chapters.map(chapter => ({
    header: `第${chapter.index + 1}章《${chapter.title}》\n摘要：${chapter.summary || '（无）'}\n正文：`,
    content: String(chapter.content || '')
  }))
  const complete = rows.map(row => `${row.header}${row.content}`).join('\n\n')
  if (complete.length <= maxChars) return complete

  const fixedLength = rows.reduce((sum, row) => sum + row.header.length, 0) + Math.max(0, rows.length - 1) * 2
  if (fixedLength >= maxChars) return rows.map(row => row.header).join('\n\n').slice(0, maxChars)

  const blocks: string[] = []
  let bodyRemaining = maxChars - fixedLength
  const truncatedNote = '\n（本章正文因卷审计上限截断）'
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index]
    const chaptersRemaining = rows.length - index
    const bodyBudget = Math.floor(bodyRemaining / chaptersRemaining)
    const body = row.content.length <= bodyBudget
      ? row.content
      : bodyBudget > truncatedNote.length
        ? `${row.content.slice(0, bodyBudget - truncatedNote.length)}${truncatedNote}`
        : row.content.slice(0, bodyBudget)
    blocks.push(`${row.header}${body}`)
    bodyRemaining -= body.length
  }
  return blocks.join('\n\n')
}
