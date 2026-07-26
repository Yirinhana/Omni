// 对话历史的窗口与压缩决策（token 制，取代旧的"条数制"）。
//
// 旧实现三个常数互不咬合：prompt 只取最后 24 条、压缩要等到 60 条才触发、每次砍前 30 条——
// 于是第 25~60 条既没进摘要也没进 prompt，公子的剧情拍板会被静默吞掉（长书项目里指令密集）。
// 现在的契约：**凡是没被压进摘要的消息，一律进 prompt**；靠压缩把总量压住，而不是靠切窗口。
// promptWindowStart 只是压缩失效（模型连挂）时的兜底，正常情况恒返回 0。
import { MODEL_CONTEXT_LIMITS, DEFAULT_CONTEXT_LIMIT, estimateFixedOverhead, estimateMessageTokens } from './contextBudget'

export interface HistoryWindowOpts {
  /** 当前尚未压缩的消息正文（按时间正序） */
  messageTexts: string[]
  /** 已有的前情摘要（也占上下文） */
  summaryText?: string
  model?: string
  /** 直接指定窗口上限；不给则按 model 查表 */
  limit?: number
  systemPromptChars?: number
  toolSchemaChars?: number
  /** 最近多少条永不动（压缩会丢失细节，近处的对话要原样保留） */
  minKeep?: number
}

export interface CompressionPlan {
  shouldCompress: boolean
  /** 从最早开始压缩多少条进摘要 */
  compressCount: number
}

const DEFAULT_MIN_KEEP = 8
const DEFAULT_COMPRESS_AT_PERCENT = 55
const DEFAULT_KEEP_PERCENT = 25
const DEFAULT_MAX_PERCENT = 80

function resolveLimit(o: HistoryWindowOpts): number {
  if (o.limit && o.limit > 0) return o.limit
  return (o.model && MODEL_CONTEXT_LIMITS[o.model]) || DEFAULT_CONTEXT_LIMIT
}

/** 固定占用：系统提示词 + 工具 schema + 已有摘要 */
function fixedTokens(o: HistoryWindowOpts): number {
  const overhead = estimateFixedOverhead(o.systemPromptChars || 0, o.toolSchemaChars || 0)
  return overhead + (o.summaryText ? estimateMessageTokens(o.summaryText) : 0)
}

/**
 * 该不该压缩、压几条。超过 compressAtPercent 触发，一直压到剩余落进 keepPercent，
 * 但最近 minKeep 条永不压缩（压不动就不压——返回 false 而不是违约）。
 */
export function planHistoryCompression(
  o: HistoryWindowOpts & { compressAtPercent?: number; keepPercent?: number }
): CompressionPlan {
  const none: CompressionPlan = { shouldCompress: false, compressCount: 0 }
  const limit = resolveLimit(o)
  const minKeep = o.minKeep ?? DEFAULT_MIN_KEEP
  const compressAt = limit * (o.compressAtPercent ?? DEFAULT_COMPRESS_AT_PERCENT) / 100
  const keepTarget = limit * (o.keepPercent ?? DEFAULT_KEEP_PERCENT) / 100

  const per = o.messageTexts.map(estimateMessageTokens)
  let remaining = fixedTokens(o) + per.reduce((s, t) => s + t, 0)
  if (remaining <= compressAt) return none

  const maxCompressible = o.messageTexts.length - minKeep
  if (maxCompressible <= 0) return none

  let count = 0
  while (count < maxCompressible && remaining > keepTarget) {
    remaining -= per[count]
    count++
  }
  return count > 0 ? { shouldCompress: true, compressCount: count } : none
}

/**
 * prompt 该从第几条开始。正常返回 0（无黑洞）；只有压缩失效、占用逼近 maxPercent 时
 * 才丢弃最早的消息兜底，且不会丢到只剩不足 minKeep 条。
 */
export function promptWindowStart(o: HistoryWindowOpts & { maxPercent?: number }): number {
  const limit = resolveLimit(o)
  const minKeep = o.minKeep ?? DEFAULT_MIN_KEEP
  const cap = limit * (o.maxPercent ?? DEFAULT_MAX_PERCENT) / 100

  const per = o.messageTexts.map(estimateMessageTokens)
  let remaining = fixedTokens(o) + per.reduce((s, t) => s + t, 0)
  if (remaining <= cap) return 0

  const maxDrop = Math.max(0, o.messageTexts.length - minKeep)
  let start = 0
  while (start < maxDrop && remaining > cap) {
    remaining -= per[start]
    start++
  }
  return start
}
