// 按模型解析输出预算。
//
// 此前全仓是手写魔数（审计 8192、章节 16384、卷展开 32768、canon 65536），
// 全部远低于模型官方上限——纯属自我设限。而 v49/v50 连着两轮死在
// 「推演吃光预算、JSON 吐不出来」上，正是这个抠门造成的。
//
// 官方数字（2026-07 查证）：
//   MiniMax-M3        上下文 1M，推荐最大输出 131,072（硬上限 524,288）
//   MiniMax-M2.7      上一代，上下文 200K
//   DeepSeek-V4 全系  上下文 1M，最大输出 384,000
//
// ★ 一条事实约束（不是胆小）：**输入与输出共享同一个上下文预算**。
// 输入 90 万 token 时不可能再要 38.4 万输出，所以不写死最大值，
// 而是按「模型上限」与「这一档活儿实际需要的量级」取小。
// 说明：max_tokens 只是上限，按实际生成量计费——开大不额外花钱，只是别开出模型给不了的支票。

/** 各模型官方最大输出（token） */
export const MODEL_MAX_OUTPUT: Record<string, number> = {
  'MiniMax-M3': 131_072,
  'MiniMax-M2.7': 32_768,
  'deepseek-v4-pro': 384_000,
  'deepseek-v4-flash': 384_000
}

/** 未收录模型的保守默认（宁可保守也不开模型给不了的支票） */
export const DEFAULT_MAX_OUTPUT = 32_768

/**
 * 活儿的量级档位：
 * - audit    审计/核销/结构化小 JSON —— 推演可能很长，但结果很短
 * - chapter  单章正文、定点修订、补写
 * - longform canon 全量、卷章纲批次 —— 一次要吐几万字结构化内容
 */
export type BudgetTier = 'audit' | 'chapter' | 'longform'

/** 各档的目标量级（够用且有余，不贴着模型上限走） */
const TIER_TARGET: Record<BudgetTier, number> = {
  audit: 32_768,
  chapter: 65_536,
  longform: 131_072
}

export function resolveOutputBudget(tier: BudgetTier, model?: string): number {
  const ceiling = (model && MODEL_MAX_OUTPUT[model]) || DEFAULT_MAX_OUTPUT
  return Math.min(TIER_TARGET[tier], ceiling)
}
