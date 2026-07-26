// 卷章纲分批展开（百万字阻断 A）。
//
// 卷展开原本是"一次调用产出整卷全部章纲"，maxTokens 32768。G13 少卷大卷把 400 章书
// 切成 3-4 卷（每卷 100-133 章），G7.6 又给每章章纲加了 beats/conflictSides
// （单章从 ~100 token 涨到 300-400），两者相乘就把这一次调用压爆了——少交超 20% 直接 throw，
// 两次失败整本书 phase=error。v0.5.2 那次 800 章实跑能过，是因为当年章纲还没有这些字段。
//
// 修法不是加大 maxTokens（模型侧也有上限，且长 JSON 越长越容易截断），而是按批展开再合并。

/** 单批章数上限：25 章 × ~400 token ≈ 10K 输出，给 thinking 留足余量。 */
export const DEFAULT_MAX_CHAPTERS_PER_BATCH = 25

export interface ExpansionBatch {
  /** 本批在卷内的起始章号（1 起始） */
  start: number
  count: number
}

/**
 * 把一卷的章数拆成若干批。均分而不是塞满前几批——尾批只剩一两章时，
 * 既难承接上一批又要独自扛卷末钩子，写出来的质量最差。
 */
export function planExpansionBatches(
  chaptersTarget: number,
  maxPerBatch: number = DEFAULT_MAX_CHAPTERS_PER_BATCH
): ExpansionBatch[] {
  if (!Number.isFinite(chaptersTarget) || chaptersTarget <= 0) return []
  const cap = Math.max(1, Math.floor(maxPerBatch))
  const batchCount = Math.ceil(chaptersTarget / cap)
  const base = Math.floor(chaptersTarget / batchCount)
  const remainder = chaptersTarget % batchCount

  const batches: ExpansionBatch[] = []
  let start = 1
  for (let i = 0; i < batchCount; i++) {
    const count = base + (i < remainder ? 1 : 0)
    batches.push({ start, count })
    start += count
  }
  return batches
}

/**
 * 合并各批章纲：按批次顺序拼接并重排章号。
 * 每批都是独立调用，模型自报的 number 都从 1 起，不重排会跨批撞号。
 */
export function mergeExpandedBatches<T extends { number: number }>(batches: T[][]): T[] {
  const merged: T[] = []
  for (const batch of batches) {
    for (const chapter of batch) {
      merged.push({ ...chapter, number: merged.length + 1 })
    }
  }
  return merged
}
