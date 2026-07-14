import { describe, it, expect } from 'vitest'
import { estimateBook } from './costEstimate'

describe('estimateBook', () => {
  it('按字数与单价估算 token/成本/时长', () => {
    const e = estimateBook({ targetChapters: 100, targetWordsPerChapter: 2500, promptPrice: 1, completionPrice: 2 })
    // completion/章 = 2500*1.5 = 3750；prompt/章 = 4000；token/章 = 7750；×100 = 775000
    expect(e.estTokens).toBe(775000)
    // cost/章 = 4000/1000*1 + 3750/1000*2 = 4 + 7.5 = 11.5；×100 = 1150
    expect(e.estCost).toBe(1150)
    // 45s/章 ×100 = 4500s = 75min
    expect(e.estMinutes).toBe(75)
  })

  it('有实测每章成本时优先用实测', () => {
    const e = estimateBook({ targetChapters: 10, targetWordsPerChapter: 2500, measuredAvgCostPerChapter: 0.8 })
    expect(e.estCost).toBe(8)
  })

  it('0 章返回全 0', () => {
    const e = estimateBook({ targetChapters: 0, targetWordsPerChapter: 2500 })
    expect(e).toEqual({ estTokens: 0, estCost: 0, estMinutes: 0 })
  })

  it('缺单价时成本按 0 估（不崩）', () => {
    const e = estimateBook({ targetChapters: 5, targetWordsPerChapter: 2000 })
    expect(e.estCost).toBe(0)
    expect(e.estTokens).toBeGreaterThan(0)
  })
})
