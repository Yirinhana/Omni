import { describe, it, expect } from 'vitest'
import { seedMissingFields, finalizeSeed } from './agentSeed'

describe('seedMissingFields', () => {
  it('齐全时返回空数组', () => {
    expect(seedMissingFields({ seedSentence: '西幻大女主', genre: '西幻', targetChapters: 800 })).toEqual([])
  })
  it('逐项报缺', () => {
    const missing = seedMissingFields({})
    expect(missing.join('')).toContain('种子句')
    expect(missing.join('')).toContain('题材')
    expect(missing.join('')).toContain('章数')
  })
  it('章数越界算缺', () => {
    expect(seedMissingFields({ seedSentence: 'x', genre: 'y', targetChapters: 1001 }).length).toBe(1)
    expect(seedMissingFields({ seedSentence: 'x', genre: 'y', targetChapters: 0 }).length).toBe(1)
  })
})

describe('finalizeSeed', () => {
  it('补默认值：字数 2500、marketStyle tomato、themes []', () => {
    const s = finalizeSeed({ seedSentence: ' 西幻大女主 ', genre: '西幻', targetChapters: 800 })
    expect(s.seedSentence).toBe('西幻大女主')
    expect(s.targetWordsPerChapter).toBe(2500)
    expect(s.marketStyle).toBe('tomato')
    expect(s.themes).toEqual([])
    expect(s.tone.length).toBeGreaterThan(0)
  })
  it('保留显式值', () => {
    const s = finalizeSeed({ seedSentence: 'x', genre: 'y', targetChapters: 12, targetWordsPerChapter: 3000, marketStyle: 'free', themes: ['复仇', ''] })
    expect(s.targetWordsPerChapter).toBe(3000)
    expect(s.marketStyle).toBe('free')
    expect(s.themes).toEqual(['复仇'])
  })
  it('不完整时 throw', () => {
    expect(() => finalizeSeed({ seedSentence: 'x' })).toThrow(/不完整/)
  })
})
