// 开书前的成本/时长粗估——给普通用户一个"要花多久、多少钱"的底。
// 单价（promptPrice/completionPrice）按每 1000 token 计，与 stores/project.ts 一致。

export const COMPLETION_TOKENS_PER_CHAR = 1.5   // 中文出稿：约 1.5 token/字
export const PROMPT_TOKENS_PER_CHAPTER = 4000   // 每章注入的 canon/大纲/前情上下文粗估
export const DEFAULT_SECONDS_PER_CHAPTER = 45   // 每章生成耗时粗估

export interface BookEstimate {
  estTokens: number
  estCost: number
  estMinutes: number
}

export function estimateBook(opts: {
  targetChapters: number
  targetWordsPerChapter: number
  promptPrice?: number            // 每 1k token
  completionPrice?: number        // 每 1k token
  measuredAvgCostPerChapter?: number   // 有实测每章成本时优先
  secondsPerChapter?: number
}): BookEstimate {
  const chapters = Math.max(0, Math.floor(opts.targetChapters || 0))
  if (chapters === 0) return { estTokens: 0, estCost: 0, estMinutes: 0 }

  const completionPerCh = (opts.targetWordsPerChapter || 0) * COMPLETION_TOKENS_PER_CHAR
  const promptPerCh = PROMPT_TOKENS_PER_CHAPTER
  const tokensPerCh = completionPerCh + promptPerCh
  const estTokens = Math.round(tokensPerCh * chapters)

  const costPerCh = opts.measuredAvgCostPerChapter != null
    ? opts.measuredAvgCostPerChapter
    : (promptPerCh / 1000) * (opts.promptPrice || 0) + (completionPerCh / 1000) * (opts.completionPrice || 0)
  const estCost = Math.round(costPerCh * chapters * 100) / 100

  const secPerCh = opts.secondsPerChapter ?? DEFAULT_SECONDS_PER_CHAPTER
  const estMinutes = Math.round((secPerCh * chapters) / 60)

  return { estTokens, estCost, estMinutes }
}

/** 把估算格式化成人话（供砚秋播报/确认卡）。 */
export function formatEstimate(e: BookEstimate): string {
  const time = e.estMinutes >= 60
    ? `约 ${Math.round(e.estMinutes / 60 * 10) / 10} 小时`
    : `约 ${e.estMinutes} 分钟`
  const cost = e.estCost > 0 ? `约 ¥${e.estCost}` : '视模型单价而定'
  return `预计耗时${time}、花费${cost}（${(e.estTokens / 10000).toFixed(1)} 万 token 上下）`
}
