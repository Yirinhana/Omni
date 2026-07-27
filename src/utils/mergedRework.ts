// 合并返工：三个审计并发跑同一稿 → 发现合并成一份 → 史官只改一次。
//
// 公子点破的关键：**并行审计如果还是各修各的，只省了等待时间，改稿次数没变。**
// 原链路是 校雠审→改 → 动机审→改 → 情绪审→改，史官最多被叫起来三次，
// 而且每改一次前面的结论就作废（正文变了）——改 A 破 B 是必然的。
//
// 合并之后：一次并发审计 + 一次返工 + 一次并发复核。史官同时看见全部问题，
// 改出来的稿子是通盘协调过的，而不是三次局部手术叠在一起。

export type AuditDimension = 'consistency' | 'motivation' | 'emotion'
export type AuditSeverity = 'high' | 'medium' | 'low'

export interface AuditFinding {
  dimension: AuditDimension
  severity: AuditSeverity
  problem: string
  /** 正文原句证据（校雠官有，其余可空） */
  evidence: string
}

/** 一次返工最多塞给史官几条——三十条他改不动，只会挑着改 */
const MAX_FINDINGS_PER_REWORK = 12

const SEVERITY_RANK: Record<AuditSeverity, number> = { high: 0, medium: 1, low: 2 }

const DIMENSION_LABEL: Record<AuditDimension, string> = {
  consistency: '事实一致性',
  motivation: '人物动机',
  emotion: '情绪落点'
}

/** 合并去重 + 按严重度排序 + 截断（超限优先保高危）。 */
export function mergeAuditFindings(findings: readonly AuditFinding[]): AuditFinding[] {
  const seen = new Set<string>()
  const unique: AuditFinding[] = []
  for (const f of findings) {
    const key = `${f.dimension}|${f.problem}`
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(f)
  }
  unique.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity])
  return unique.slice(0, MAX_FINDINGS_PER_REWORK)
}

/** 一份指令覆盖全部维度。空发现返回空串——没问题就别叫史官。 */
export function buildMergedDirective(findings: readonly AuditFinding[]): string {
  if (!findings.length) return ''
  const nl = String.fromCharCode(10)
  const lines = findings.map(f => {
    const ev = f.evidence?.trim() ? `（正文原句：「${f.evidence.trim()}」）` : ''
    return `- [${DIMENSION_LABEL[f.dimension]}·${f.severity}] ${f.problem}${ev}`
  })
  return [
    '【本章返工·三方审计的问题一并修掉】',
    ...lines,
    '',
    '硬要求：',
    '- **逐条全部处理**，不许只挑好改的那几条；确实改不了的要在正文里自洽地圆过去',
    '- 一次改完：这些问题彼此相关，分开改会顾此失彼（改掉动机又破了事实）',
    '- **剧情事件、信息边界、章尾钩子一律保留**——这是返工不是重写',
    '- 字数与原稿相当（±10% 以内）'
  ].join(nl)
}
