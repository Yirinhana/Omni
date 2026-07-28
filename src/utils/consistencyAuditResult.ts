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

function normalizeIssue(value: unknown, textA: string, textB: string): ConsistencyIssue | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const severity = SEVERITY_ALIASES[String(raw.severity || '').trim().toLowerCase()]
  const problem = String(raw.problem || '').trim()
  const quoteA = String(raw.quoteA || '').trim()
  const quoteB = String(raw.quoteB || '').trim()
  if (!severity || !problem || quoteA.length < 8 || quoteB.length < 8) return null
  if (quoteA.length > 120 || quoteB.length > 120) return null
  // 冲突双方都必须有正文铁证（骨架三级匹配：截断缝合/轻微改写容忍，编造照样拒）
  if (!evidenceInText(quoteA, textA) || !evidenceInText(quoteB, textB)) return null
  return { severity, problem, quoteA, quoteB }
}

/** 只接受两句引证都落在正文里的矛盾报告（最多 5 条）。 */
export function parseConsistencyAudit(value: unknown, chapterText: string): ConsistencyAuditResult | null {
  return parseCrossTextConsistencyAudit(value, chapterText, chapterText)
}

/**
 * 跨文本版：quoteA 必须出自 textA，quoteB 必须出自 textB，两边分开校验。
 *
 * 番外校雠的冲突天然分居两份文本（quoteA=番外正文、quoteB=已完本正文），
 * 把两份合并成一份再校验会开出一条假阳性通道——两句都取自同一侧也能通过，
 * 那样"番外和正文打架"就变成了"番外自己跟自己打架"也算数。
 */
export function parseCrossTextConsistencyAudit(
  value: unknown,
  textA: string,
  textB: string
): ConsistencyAuditResult | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (!Array.isArray(raw.issues)) return null
  const issues = raw.issues.slice(0, 5).map(item => normalizeIssue(item, textA, textB))
  if (issues.some(issue => issue === null)) return null
  const normalized = issues as ConsistencyIssue[]
  return { ok: normalized.length === 0, issues: normalized }
}

export function blockingConsistencyIssues(result: ConsistencyAuditResult): ConsistencyIssue[] {
  return result.issues.filter(issue => issue.severity === 'high')
}

/** 逐章审计留档：v46 实测发现审计结果只进技能报告的聚合数字，事后无法把 finding 与正文配对判误报。 */
export interface ConsistencyAuditRecord {
  chapterIndex: number
  /** clean=无高危（含仅低风险）｜reworked=返工后清零｜unresolved=返工后仍有高危｜degraded=审计员两次无法采信 */
  status: 'clean' | 'reworked' | 'unresolved' | 'degraded'
  /** 返工前的高危项数（判"校雠官抓到的是不是真问题"要看这个和 status 的组合） */
  blockingBefore: number
  reworked: boolean
  issues: ConsistencyIssue[]
}

const MAX_QUOTE_CHARS = 120

export function buildConsistencyAuditRecord(opts: {
  chapterIndex: number
  audit: ConsistencyAuditResult
  reworked: boolean
  blockingBefore: number
}): ConsistencyAuditRecord {
  const remaining = blockingConsistencyIssues(opts.audit).length
  const status: ConsistencyAuditRecord['status'] = opts.audit.degraded
    ? 'degraded'
    : remaining > 0
      ? 'unresolved'
      : opts.reworked && opts.blockingBefore > 0
        ? 'reworked'
        : 'clean'
  return {
    chapterIndex: opts.chapterIndex,
    status,
    blockingBefore: opts.blockingBefore,
    reworked: opts.reworked,
    // 低风险项也留档：判误报要的正是"它报了什么、正文里是什么"
    issues: opts.audit.issues.map(issue => ({
      ...issue,
      quoteA: issue.quoteA.slice(0, MAX_QUOTE_CHARS),
      quoteB: issue.quoteB.slice(0, MAX_QUOTE_CHARS)
    }))
  }
}
