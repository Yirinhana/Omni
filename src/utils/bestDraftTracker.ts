// 多轮返工里的"最优稿"记账。
//
// v53 实测暴露的真 bug（三审并发重构自己引入的）：合并返工会把**更差的稿**当成最终稿。
// 原写法让一个 best 变量身兼两职——既当"迄今最优稿"，又当"下一轮的输入"。
// 返工产出的新稿直接赋给 best，下一轮若评分更差，`score < bestScore` 不成立，
// best 就停在那份更差的稿上；而随稿返回的审计结果仍来自旧稿，
// 于是留档描述的根本不是保存下来的那一稿。
//
// 与 v48 在拷问循环里修过的是同一类错，教训写死在这里：
// **"最优稿"和"下一轮输入"必须是两个变量。**
//
// 采纳尺度与 pickCleanerDraft 一致：严格更优才换稿，持平沿用旧的。

export interface BestDraftTracker<TDraft, TPayload> {
  /** 复核一稿：分数越低越干净 */
  observe(draft: TDraft, score: number, payload: TPayload): void
  /** 交出返工稿作为下一轮输入——**不动最优稿**（它还没被复核） */
  rework(draft: TDraft): void
  /** 下一轮该喂给模型的稿 */
  nextInput(): TDraft
  /** 迄今最干净、且**被复核过**的稿 */
  best(): TDraft
  /** 最优稿对应的审计结果（没复核过任何一稿时为 null） */
  bestPayload(): TPayload | null
  /** 实际跑了几轮返工（留档要能事后判返工到底跑没跑） */
  reworkRounds(): number
}

export function createBestDraftTracker<TDraft, TPayload>(initial: TDraft): BestDraftTracker<TDraft, TPayload> {
  let bestDraft = initial
  let bestScore = Number.POSITIVE_INFINITY
  let payload: TPayload | null = null
  let input = initial
  let rounds = 0

  return {
    observe(draft, score, next) {
      if (score < bestScore) {
        bestScore = score
        bestDraft = draft
        payload = next
      }
    },
    rework(draft) {
      rounds++
      input = draft      // 只换输入；这稿还没复核，没资格当最优
    },
    nextInput: () => input,
    best: () => bestDraft,
    bestPayload: () => payload,
    reworkRounds: () => rounds
  }
}
