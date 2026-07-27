// 种子同一性判定（治"重复落种"）。
//
// 砚秋会把旧指令重放——历史里那条"开书"在她看来永远像是还没办，于是同一句话
// 说三遍就落三次种。原来的幂等只在"确认卡还挂着 + seedSentence 逐字相同"时生效：
// 她换个措辞或多个逗号就绕过去了（公子看到的"两次工单"），
// 而书一旦开跑，pendingSeed 清空，重放连拦都不拦。
//
// G8 期3 之后这条更要紧：以前顶多多刷一张卡，现在会真开出第二本书。

/** 归一化：标点与空白不算差异，实词变了才算换书 */
export function normalizeSeedText(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[\s　]/g, '')
    // 中英标点一并抹掉（她复述时爱换标点）
    .replace(/[，。、；：！？「」『』《》〈〉（）()[\]【】…—\-·~,.;:!?'"`]/g, '')
}

/** 只认一句话故事；其余字段（章数/风格/标题）随便带，不参与判同 */
export type SeedLike = { seedSentence?: string }

/**
 * 两颗种子是不是同一本书。
 * 只看一句话故事——章数/风格/标题不同属于"改参数"，不是开新书。
 */
export function isSameSeed(a: SeedLike | null | undefined, b: SeedLike | null | undefined): boolean {
  if (!a || !b) return false
  const left = normalizeSeedText(a.seedSentence || '')
  const right = normalizeSeedText(b.seedSentence || '')
  if (!left || !right) return false     // 空句子不冒充"已落过"
  return left === right
}
