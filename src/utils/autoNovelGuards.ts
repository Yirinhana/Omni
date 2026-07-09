/**
 * 自动模式管线的守卫纯函数。
 * 背景：v0.5.1 前 start() 永远 mode='short'，且编剧静默截断章数
 * （用户要 800 章实际拿到 36 章还显示"完成"）。
 */
export function resolveNovelMode(targetChapters: number, threshold: number): 'short' | 'long' {
  return targetChapters > threshold ? 'long' : 'short'
}

/** 编剧多交章截取到目标数：多交会按多出的章数烧钱（实测要 3 章给 16 章照跑） */
export function clampActsToTarget<T extends { chapters: unknown[] }>(acts: T[], target: number): T[] {
  let remaining = target
  const out: T[] = []
  for (const act of acts) {
    if (remaining <= 0) break
    const take = act.chapters.slice(0, remaining)
    remaining -= take.length
    out.push({ ...act, chapters: take })
  }
  return out
}

export function assertOutlineCoverage(flatCount: number, targetChapters: number): void {
  const minimum = Math.ceil(targetChapters * 0.8)
  if (flatCount < minimum) {
    throw new Error(
      `编剧只规划了 ${flatCount} 章，低于目标 ${targetChapters} 章的 80%（至少 ${minimum} 章）。` +
      `拒绝静默截断——请点重试，或降低章数目标。`
    )
  }
}

/** 卷间停靠判定：本章是当前卷最后一章、全书还没写完、且开了检阅开关。 */
export function shouldGateAfterChapter(
  positionInVolume: number,
  volumeChapterCount: number,
  chapterIndex: number,
  totalChapters: number,
  gateEnabled: boolean
): boolean {
  if (!gateEnabled) return false
  if (volumeChapterCount <= 0) return false
  if (positionInVolume !== volumeChapterCount - 1) return false
  return chapterIndex + 1 < totalChapters
}
