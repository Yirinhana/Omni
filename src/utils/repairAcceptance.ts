// 返工采纳规则：各程序闸共用一把尺。
//
// 真机教训：明暗线校验的返工轮无条件采纳返工稿（canon = repaired），返工把违规改多了
// 照样收下——而校雠官那边早就是「更少才采纳」。同一个判断散在两处、写法不一致，
// 结果就是有的闸有牙齿、有的闸反而帮倒忙。统一到这里。

export interface RepairDraft<T> {
  artifact: T
  violations: readonly string[]
}

export interface RepairChoice<T> {
  artifact: T
  violations: readonly string[]
  /** 是否真的采纳了返工稿 */
  improved: boolean
}

/** 只在返工稿违规**更少**时采纳；持平或更糟一律沿用原稿。 */
export function pickCleanerDraft<T>(current: RepairDraft<T>, candidate: RepairDraft<T>): RepairChoice<T> {
  if (candidate.violations.length < current.violations.length) {
    return { artifact: candidate.artifact, violations: candidate.violations, improved: true }
  }
  return { artifact: current.artifact, violations: current.violations, improved: false }
}
