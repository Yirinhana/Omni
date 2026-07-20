import { describe, it, expect } from 'vitest'
import { priceForModel, estimateCallCost } from './modelPricing'

describe('priceForModel', () => {
  it('精确命中', () => {
    expect(priceForModel('minimax-m3')?.inputPer1M).toBeCloseTo(2.16)
    expect(priceForModel('deepseek-v4-flash')?.outputPer1M).toBe(2)
  })
  it('大小写与前缀命中', () => {
    expect(priceForModel('MiniMax-M3')).not.toBeNull()
    expect(priceForModel('minimax-m3-2026')).not.toBeNull()
  })
  it('未收录模型 → null（回落全局单价，不瞎编）', () => {
    expect(priceForModel('gpt-5.5')).toBeNull()
    expect(priceForModel(undefined)).toBeNull()
    expect(priceForModel('')).toBeNull()
  })
  it('免费池模型价格为 0', () => {
    expect(priceForModel('glm-4.6')?.inputPer1M).toBe(0)
    expect(priceForModel('kimi-k2-thinking')?.outputPer1M).toBe(0)
  })
})

describe('estimateCallCost', () => {
  it('命中模型定价：按百万 token 单价算', () => {
    // deepseek-v4-flash：1M 输入 ¥1 + 1M 输出 ¥2 → 共 ¥3
    expect(estimateCallCost('deepseek-v4-flash', 1_000_000, 1_000_000, { promptPer1K: 9, completionPer1K: 9 })).toBeCloseTo(3)
  })
  it('未命中：回落全局单价（¥/千 token）', () => {
    expect(estimateCallCost('unknown-model', 1000, 1000, { promptPer1K: 0.0012, completionPer1K: 0.006 })).toBeCloseTo(0.0072)
  })
  it('免费模型：0', () => {
    expect(estimateCallCost('glm-4.6', 500_000, 500_000, { promptPer1K: 1, completionPer1K: 1 })).toBe(0)
  })
})
