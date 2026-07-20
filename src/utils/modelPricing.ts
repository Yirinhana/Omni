// 分模型定价表（¥/百万 token，输入/输出）。只收录有公开来源的价格，
// 未收录的模型回落到调用方给的全局单价（设置页可改），不瞎编数字。
// 来源（2026-07 查）：
//   MiniMax M3 促销价（官方永久五折）：$0.30/$1.20 每百万 —— 澎湃新闻 2026-06-15 报道，
//     按 1 USD ≈ 7.2 CNY 折算为 ¥2.16/¥8.64。标准价为 $0.60/$2.40，促销结束后应上调。
//   DeepSeek V4-Flash：¥1/¥2 每百万 —— 腾讯云开发者社区 2026-07-10 报道。
//   DeepSeek V4-Pro：¥3/¥6 每百万（缓存未命中输入）—— 新浪财经 2026-05-25 报道。
//   mida.ai 免费池（glm-4.6 / kimi-k2-thinking / minimax-m2 等经 mimocode 网关）：免费，记 ¥0。
export interface ModelPrice {
  inputPer1M: number   // ¥/百万输入 token
  outputPer1M: number  // ¥/百万输出 token
  note?: string
}

const MODEL_PRICES: Record<string, ModelPrice> = {
  'minimax-m3': { inputPer1M: 2.16, outputPer1M: 8.64, note: 'MiniMax M3 促销价 $0.30/$1.20（按 7.2 折算）' },
  'deepseek-v4-flash': { inputPer1M: 1, outputPer1M: 2, note: 'DeepSeek V4-Flash' },
  'deepseek-v4-flash-free': { inputPer1M: 0, outputPer1M: 0, note: '免费池' },
  'deepseek-v4-pro': { inputPer1M: 3, outputPer1M: 6, note: 'DeepSeek V4-Pro' },
  'glm-4.6': { inputPer1M: 0, outputPer1M: 0, note: 'mida.ai 免费池' },
  'kimi-k2-thinking': { inputPer1M: 0, outputPer1M: 0, note: 'mida.ai 免费池' },
  'minimax-m2': { inputPer1M: 0, outputPer1M: 0, note: 'mida.ai 免费池（直连 MiniMax 官方则无此价）' }
}

/** 查某模型的单价：精确命中 → 前缀命中（如 minimax-m3-20260601）→ null（回落全局单价）。 */
export function priceForModel(model?: string | null): ModelPrice | null {
  if (!model) return null
  const key = model.trim().toLowerCase()
  if (!key) return null
  if (MODEL_PRICES[key]) return MODEL_PRICES[key]
  const prefix = Object.keys(MODEL_PRICES).find(k => key.startsWith(k))
  return prefix ? MODEL_PRICES[prefix] : null
}

/**
 * 算一次调用的成本（¥）。有模型单价用模型单价，否则用全局回落单价（¥/千 token，与旧逻辑一致）。
 */
export function estimateCallCost(
  model: string | null | undefined,
  promptTokens: number,
  completionTokens: number,
  fallback: { promptPer1K: number; completionPer1K: number }
): number {
  const p = priceForModel(model)
  if (p) return (promptTokens / 1_000_000) * p.inputPer1M + (completionTokens / 1_000_000) * p.outputPer1M
  return (promptTokens / 1000) * fallback.promptPer1K + (completionTokens / 1000) * fallback.completionPer1K
}
