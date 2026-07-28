// 章节字数硬闸：判定、择稿、返工指令。
//
// 本项目反复验证过「prompt 层约束字数无效」——v53 拍预算 0.68-2.27x、
// v55 越界 4/15。主管线早有硬闸（区间外带具体反馈返工、取最接近的稿），
// 而番外只把区间写进 prompt、程序端只拦 `<200 字`（2026-07-28 审计 P2）。
// 番外只有 2-3 章，单章写飞的代价比正文更大。
//
// 抽成纯函数让两处共用同一把尺，也省得各写一套判定。

export interface WordRange {
  min: number
  max: number
}

export function inWordRange(count: number, min: number, max: number): boolean {
  return count >= min && count <= max
}

/** 离区间多远（区间内为 0） */
function distanceToRange(count: number, range: WordRange): number {
  if (count < range.min) return range.min - count
  if (count > range.max) return count - range.max
  return 0
}

/**
 * 返工稿要不要采纳：只在**更接近区间**时换。
 * 持平沿用原稿——与本项目其它返工闸（pickCleanerDraft / rhythmScore）同一把尺。
 */
export function pickCloserToTarget(
  currentCount: number,
  candidateCount: number,
  range: WordRange
): 'current' | 'candidate' {
  return distanceToRange(candidateCount, range) < distanceToRange(currentCount, range)
    ? 'candidate'
    : 'current'
}

/** 带具体数字的返工指令：只说"字数不对"没有用，要说超/缺多少、往哪儿动。 */
export function buildWordCountDirective(count: number, range: WordRange): string {
  const over = count > range.max
  const gap = over ? count - range.max : range.min - count
  return [
    `【字数返工】你上一稿写了 ${count} 字，硬性区间是 ${range.min}-${range.max} 字，不合格。`,
    over
      ? `超了 ${gap} 字。删掉重复的心理描写与可省的过场，压缩铺垫，保留冲突与关键动作。`
      : `还缺 ${gap} 字。把已有场景展开：补人物动作细节、对白往来与环境反应。`,
    '不许靠注水、重复同一件事或拖沓句式凑字数——情节密度不能因为改字数而下降。'
  ].join('\n')
}
