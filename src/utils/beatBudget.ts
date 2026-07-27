// 章纲节拍字数预算归一化。
//
// v53 实测：章字数 8/15 越界、末章 3906 对 2640 的上限。根因不在写作层，在章纲层——
// 各拍 estWords 之和按卷是个常数，跟目标字数毫无关系：
//   卷一 1500-2000（0.68-0.91x）｜卷二 5000（2.27x）｜卷三 3500（1.59x）
// 而史官 prompt 逐拍印着"约 1250 字"，等于每章都被推着写长。
//
// 章纲 prompt 明写"各拍 estWords 之和≈本章目标字数"，模型照样不听。这正是本项目
// 反复吃过的亏——**prompt 层约束字数无效**。按 canonGuard / fixParagraphStyle 的
// 老规矩：prompt 没牙齿就程序化。
//
// 按比例缩放而不是平均分配：模型对"哪一拍该重"的判断有价值，要保留；
// 只有它压根没填字数时才平均分。

export interface BeatWithBudget {
  estWords: number
  [key: string]: unknown
}

/** 与目标的偏离在此之内就不动手（模型判断合理时别瞎改） */
const TOLERANCE = 0.1

export function normalizeBeatBudget<T extends BeatWithBudget>(beats: readonly T[], targetWords: number): T[] {
  if (!beats.length || !(targetWords > 0)) return [...beats]

  const sum = beats.reduce((s, b) => s + (Number(b.estWords) || 0), 0)
  if (sum > 0 && Math.abs(sum - targetWords) / targetWords <= TOLERANCE) return [...beats]

  // 模型没填字数：没有轻重信息可保留，平均分
  const scaled = sum > 0
    ? beats.map(b => ({ ...b, estWords: Math.round((Number(b.estWords) || 0) * targetWords / sum) }))
    : beats.map(b => ({ ...b, estWords: Math.round(targetWords / beats.length) }))

  // 四舍五入的零头补到最大的一拍上，让总和**精确**等于目标
  const drift = targetWords - scaled.reduce((s, b) => s + b.estWords, 0)
  if (drift !== 0) {
    let at = 0
    for (let i = 1; i < scaled.length; i++) if (scaled[i].estWords > scaled[at].estWords) at = i
    scaled[at] = { ...scaled[at], estWords: Math.max(0, scaled[at].estWords + drift) }
  }
  return scaled
}
