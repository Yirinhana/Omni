// 证据匹配统一走骨架层（真机 v39：6/16 审计失败同源——引证标点差异被严格 includes 误杀）。
import { evidenceInText } from './evidenceMatch'

export type MotivationIssueSeverity = 'high' | 'medium' | 'low'

export interface MotivationAuditIssue {
  severity: MotivationIssueSeverity
  who: string
  problem: string
  quote: string
}

export interface MotivationAuditResult {
  ok: boolean
  issues: MotivationAuditIssue[]
  /** 审计员自身失败被降级跳过（结构坏/引证不原文）——红标，正文不受影响 */
  degraded?: boolean
}

const SEVERITY_ALIASES: Record<string, MotivationIssueSeverity> = {
  high: 'high',
  medium: 'medium',
  low: 'low',
  '高': 'high',
  '中': 'medium',
  '低': 'low'
}

function normalizeIssue(value: unknown, chapterText: string): MotivationAuditIssue | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const severity = SEVERITY_ALIASES[String(raw.severity || '').trim().toLowerCase()]
  const who = String(raw.who || '').trim()
  const problem = String(raw.problem || '').trim()
  const quote = String(raw.quote || '').trim()
  if (!severity || !who || !problem || !quote || quote.length > 30 || !evidenceInText(quote, chapterText)) return null
  return { severity, who, problem, quote }
}

/**
 * Only accepts findings backed by an exact quote from the submitted chapter.
 * This keeps a speculative reviewer from forcing prose rewrites without evidence.
 */
export function parseMotivationAudit(value: unknown, chapterText: string): MotivationAuditResult | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (typeof raw.ok !== 'boolean' || !Array.isArray(raw.issues)) return null
  const issues = raw.issues.slice(0, 5).map(item => normalizeIssue(item, chapterText))
  if (issues.some(issue => issue === null)) return null
  const normalized = issues as MotivationAuditIssue[]
  return { ok: normalized.length === 0, issues: normalized }
}

export function blockingMotivationIssues(result: MotivationAuditResult): MotivationAuditIssue[] {
  return result.issues.filter(issue => issue.severity !== 'low')
}

export function motivationIssueScore(issues: readonly MotivationAuditIssue[]): number {
  return issues.reduce((score, issue) => score + (issue.severity === 'high' ? 100 : issue.severity === 'medium' ? 10 : 1), 0)
}
