// 稿件质量比较：未核验不得冒充零问题。
//
// 2026-07-28 静态审计 P1 第五条：动机/情绪/一致性审计两次失败后返回 degraded，
// 调用方按"零发现"处理——于是这一稿得 0 分，**满分**。三个审计全挂的稿
// 会赢过"全部核验通过、只有一处低风险"的稿。审计员掉链子反倒成了择优优势。
//
// 比法用**字典序**而不是加权和：先比"核验全不全"，再比"问题多不多"。
// 加权和永远要回答"一次未核验值几分"这种没有正确答案的问题；
// 而需求本身就是分层的——未核验的稿**不该**成为最佳稿，period。

export interface DraftQuality {
  /** 有几个维度没能核验（审计员自己掉链子） */
  unverifiedDimensions: number
  /** 已核验维度里发现问题的加权分：高 5 / 中 2 / 低 1 */
  findingScore: number
}

/** 负数表示 a 更好（可直接用于 sort / 择优）。 */
export function compareDraftQuality(a: DraftQuality, b: DraftQuality): number {
  if (a.unverifiedDimensions !== b.unverifiedDimensions) {
    return a.unverifiedDimensions - b.unverifiedDimensions
  }
  return a.findingScore - b.findingScore
}

/** 单个维度的审计结局：跑通 / 审计员掉链子 / 本章压根不需要跑 */
export type AuditOutcome = 'ok' | 'degraded' | 'skipped'

const DIMENSION_LABEL: Record<string, string> = {
  motivation: '动机',
  emotion: '情绪',
  consistency: '一致性'
}

export interface VerificationSummary {
  status: 'verified' | 'unverified'
  unverifiedDimensions: number
  /** 人话说明哪些维度没验成——公子要看得出，不能只给个总数 */
  note: string
}

export function summarizeVerification(outcomes: Record<string, AuditOutcome>): VerificationSummary {
  const failed = Object.entries(outcomes)
    .filter(([, outcome]) => outcome === 'degraded')
    .map(([key]) => DIMENSION_LABEL[key] || key)
  if (!failed.length) {
    return { status: 'verified', unverifiedDimensions: 0, note: '' }
  }
  return {
    status: 'unverified',
    unverifiedDimensions: failed.length,
    note: `未能核验：${failed.join('、')}`
  }
}

/**
 * 把字典序压成单个数值，供只接受数值的择优器（bestDraftTracker）使用。
 *
 * 这不是退回加权和：基数取得足够大、且问题分被钳到基数以内，
 * 所以"未核验维度数"永远盖过"问题分"——与 compareDraftQuality 严格等价。
 * 钳制是必须的，否则问题分溢出基数就会悄悄退化成加权和。
 */
const RANK_RADIX = 1000

export function qualityRank(q: DraftQuality): number {
  return q.unverifiedDimensions * RANK_RADIX + Math.min(Math.max(0, q.findingScore), RANK_RADIX - 1)
}

