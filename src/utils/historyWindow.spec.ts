import { describe, it, expect } from 'vitest'
import { planHistoryCompression, promptWindowStart } from './historyWindow'

/**
 * 这两个函数联手保证"无黑洞"：凡是没被压进摘要的消息，一律进 prompt。
 * 旧实现三个常数不咬合（窗口 24 条 / 压缩阈值 60 条），第 25~60 条既不在摘要也不在窗口。
 */

const base = { limit: 100_000, systemPromptChars: 0, toolSchemaChars: 0, minKeep: 2 }

/** 每条 15000 字 ≈ 10008 token；固定开销下限 4000。 */
function msgs(n: number): string[] {
  return Array.from({ length: n }, () => 'x'.repeat(15_000))
}

describe('planHistoryCompression', () => {
  it('占用未到压缩线时不压缩', () => {
    // 3 条 = 30024 + 4000 = 34024 → 34% < 55%
    const plan = planHistoryCompression({ ...base, messageTexts: msgs(3) })
    expect(plan).toEqual({ shouldCompress: false, compressCount: 0 })
  })

  it('占用超过压缩线时压缩最早的若干条', () => {
    // 6 条 = 60048 + 4000 = 64048 → 64% > 55%
    const plan = planHistoryCompression({ ...base, messageTexts: msgs(6) })
    expect(plan.shouldCompress).toBe(true)
    expect(plan.compressCount).toBeGreaterThan(0)
  })

  it('压缩后的剩余占用落到保留线以内', () => {
    const texts = msgs(6)
    const plan = planHistoryCompression({ ...base, messageTexts: texts })
    const remaining = texts.slice(plan.compressCount)
    // keepPercent 默认 25 → 25000 token；剩余 2 条 = 20016 + 4000 = 24016
    const tokens = remaining.reduce((s, t) => s + Math.round(t.length / 1.5) + 8, 0) + 4000
    expect(tokens).toBeLessThanOrEqual(25_000)
  })

  it('永不压缩最近 minKeep 条', () => {
    const plan = planHistoryCompression({ ...base, minKeep: 4, messageTexts: msgs(6) })
    expect(plan.compressCount).toBeLessThanOrEqual(2)
  })

  it('消息条数不足 minKeep 时即使超线也不压缩', () => {
    const plan = planHistoryCompression({ ...base, minKeep: 8, messageTexts: msgs(6) })
    expect(plan).toEqual({ shouldCompress: false, compressCount: 0 })
  })

  it('已有摘要的体积计入占用', () => {
    // 4 条 = 40032 + 4000 = 44032（44%，不压缩）；加 20000 字摘要 → +13341 → 57% 触发
    const texts = msgs(4)
    expect(planHistoryCompression({ ...base, messageTexts: texts }).shouldCompress).toBe(false)
    expect(
      planHistoryCompression({ ...base, messageTexts: texts, summaryText: 'x'.repeat(20_000) }).shouldCompress
    ).toBe(true)
  })
})

describe('promptWindowStart', () => {
  it('常态下从 0 开始——没被压缩的消息一条都不丢（无黑洞）', () => {
    expect(promptWindowStart({ ...base, messageTexts: msgs(6) })).toBe(0)
  })

  it('压缩失效导致占用逼近窗口上限时，兜底丢弃最早的消息', () => {
    // 10 条 = 100080 + 4000 → 104% > 80%
    const start = promptWindowStart({ ...base, messageTexts: msgs(10) })
    expect(start).toBeGreaterThan(0)
  })

  it('兜底丢弃后剩余占用落到上限以内', () => {
    const texts = msgs(10)
    const start = promptWindowStart({ ...base, messageTexts: texts })
    const tokens = texts.slice(start).reduce((s, t) => s + Math.round(t.length / 1.5) + 8, 0) + 4000
    expect(tokens).toBeLessThanOrEqual(80_000)
  })

  it('兜底也不会丢到只剩不足 minKeep 条', () => {
    const start = promptWindowStart({ ...base, minKeep: 3, messageTexts: msgs(10) })
    expect(10 - start).toBeGreaterThanOrEqual(3)
  })
})
