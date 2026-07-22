import { describe, it, expect } from 'vitest'
import { estimateContextUsage, estimateMessageTokens, estimateFixedOverhead, DEFAULT_CONTEXT_LIMIT } from './contextBudget'

describe('contextBudget', () => {
  it('单条消息：字符折 token + 结构开销', () => {
    expect(estimateMessageTokens('')).toBe(8)
    expect(estimateMessageTokens('一二三')).toBe(2 + 8) // 3字/1.5=2
  })

  it('固定开销有下限 4000', () => {
    expect(estimateFixedOverhead(0, 0)).toBe(4000)
    expect(estimateFixedOverhead(15000, 15000)).toBe(20000)
  })

  it('汇总：消息+开销，未知模型走默认窗口，占比封顶 100', () => {
    const u = estimateContextUsage(['一'.repeat(1500)], { model: '不存在的模型' })
    expect(u.limit).toBe(DEFAULT_CONTEXT_LIMIT)
    expect(u.tokens).toBe(1000 + 8 + 4000)
    expect(u.percent).toBe(Math.round(u.tokens / DEFAULT_CONTEXT_LIMIT * 100))
    const big = estimateContextUsage(['一'.repeat(900_000)], {})
    expect(big.percent).toBe(100)
  })

  it('已知模型用其窗口', () => {
    const u = estimateContextUsage([], { model: 'deepseek-v4-flash' })
    expect(u.limit).toBe(1_000_000)
  })
})
