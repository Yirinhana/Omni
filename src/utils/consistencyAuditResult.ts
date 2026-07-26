// 章级一致性审计结果类型与解析。证据匹配统一走骨架三级（evidenceMatch）。

import { evidenceInText } from './evidenceMatch'

export type ConsistencyIssueSeverity = 'high' | 'medium' | 'low'

export interface ConsistencyIssue {
  severity: ConsistencyIssueSeverity
  problem: string
  quoteA: string
  quoteB: string
}

export interface ConsistencyAuditResult {
  ok: boolean
  issues: ConsistencyIssue[]
  /** 审计员自身失败被降级跳过（结构坏/引证不原文）——红标，正文不受影响 */
  degraded?: boolean
}

const SEVERITY_ALIASES: Record<string, ConsistencyIssueSeverity> = {
  high: 'high', medium: 'medium', low: 'low',
  '高': 'high', '中': 'medium', '低': 'low'
}

function normalizeIssue(value: unknown, chapterText: string): ConsistencyIssue | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const severity = SEVERITY_ALIASES[String(raw.severity || '').trim().toLowerCase()]
  const problem = String(raw.problem || '').trim()
  const quoteA = String(raw.quoteA || '').trim()
  const quoteB = String(raw.quoteB || '').trim()
  if (!severity || !problem || quoteA.length < 8 || quoteB.length < 8) return null
  if (quoteA.length > 120 || quoteB.length > 120) return null
  // 冲突双方都必须有正文铁证（骨架三级匹配：截断缝合/轻微改写容忍，编造照样拒）
  if (!evidenceInText(quoteA, chapterText) || !evidenceInText(quoteB, chapterText)) return null
  return { severity, problem, quoteA, quoteB }
}

/** 只接受两句引证都落在正文里的矛盾报告（最多 5 条）。 */
export function parseConsistencyAudit(value: unknown, chapterText: string): ConsistencyAuditResult | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (!Array.isArray(raw.issues)) return null
  const issues = raw.issues.slice(0, 5).map(item => normalizeIssue(item, chapterText))
  if (issues.some(issue => issue === null)) return null
  const normalized = issues as ConsistencyIssue[]
  return { ok: normalized.length === 0, issues: normalized }
}

export function blockingConsistencyIssues(result: ConsistencyAuditResult): ConsistencyIssue[] {
  return result.issues.filter(issue => issue.severity === 'high')
}
