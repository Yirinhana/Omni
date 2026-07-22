// 上下文窗口占用估算：给 UI 一个实时的"她还剩多少上下文"指示。
// 估算法（粗但够用）：中文字 ≈ 1 token/1.5 字，每条消息加 8 token 结构开销；
// 固定开销 = concierge 系统提示词(含状态摘要) + 43 个工具 schema，按字符粗折。

export interface ContextUsage {
  tokens: number      // 估算总占用
  limit: number       // 模型上下文窗口
  percent: number     // 0-100
}

/** 各模型上下文窗口（公称值；拿不准的按保守填，后面实测再校准） */
export const MODEL_CONTEXT_LIMITS: Record<string, number> = {
  // 官方文档口径：DeepSeek V4 全系 1M 标配（api-docs.deepseek.com/news/news260424）；
  // MiniMax-M3 官方 1M（minimaxi.com/blog/minimax-m3，保底 512K）
  'deepseek-v4-flash': 1_000_000,
  'deepseek-v4-pro': 1_000_000,
  'MiniMax-M3': 1_000_000,
  'MiniMax-M2.7': 200_000   // 上一代，官方窗口未见 1M 口径，保守取 200K
}
export const DEFAULT_CONTEXT_LIMIT = 128_000

/** 固定开销：系统提示词+工具表，按字符数 /1.5 折 token，下限 4000 */
export function estimateFixedOverhead(systemPromptChars: number, toolSchemaChars: number): number {
  return Math.max(4000, Math.round((systemPromptChars + toolSchemaChars) / 1.5))
}

/** 单条消息估算：文本字符 /1.5 + 结构开销 8 */
export function estimateMessageTokens(text: string): number {
  return Math.round((text || '').length / 1.5) + 8
}

/** 汇总：消息列表 + 固定开销 → 占用与占比 */
export function estimateContextUsage(
  messageTexts: string[],
  opts: { model?: string; systemPromptChars?: number; toolSchemaChars?: number }
): ContextUsage {
  const limit = (opts.model && MODEL_CONTEXT_LIMITS[opts.model]) || DEFAULT_CONTEXT_LIMIT
  const msgTokens = messageTexts.reduce((s, t) => s + estimateMessageTokens(t), 0)
  const tokens = msgTokens + estimateFixedOverhead(opts.systemPromptChars || 0, opts.toolSchemaChars || 0)
  return { tokens, limit, percent: Math.min(100, Math.round(tokens / limit * 100)) }
}
