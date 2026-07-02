/**
 * 自动模式管线的守卫纯函数。
 * 背景：v0.5.1 前 start() 永远 mode='short'，且编剧静默截断章数
 * （用户要 800 章实际拿到 36 章还显示"完成"）。
 */
export function resolveNovelMode(targetChapters: number, threshold: number): 'short' | 'long' {
  return targetChapters > threshold ? 'long' : 'short'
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
