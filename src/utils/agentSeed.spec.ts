import { describe, it, expect } from 'vitest'
import { explicitSeedConstraints, mergeExplicitSeedConstraints, seedMissingFields, finalizeSeed } from './agentSeed'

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
    const s = finalizeSeed({
      seedSentence: 'x',
      genre: 'y',
      targetChapters: 12,
      targetWordsPerChapter: 3000,
      targetVolumes: 3,
      volumeChapterTargets: [4, 4, 4],
      marketStyle: 'free',
      themes: ['复仇', '']
    })
    expect(s.targetWordsPerChapter).toBe(3000)
    expect(s.targetVolumes).toBe(3)
    expect(s.volumeChapterTargets).toEqual([4, 4, 4])
    expect(s.marketStyle).toBe('free')
    expect(s.themes).toEqual(['复仇'])
  })
  it('不完整时 throw', () => {
    expect(() => finalizeSeed({ seedSentence: 'x' })).toThrow(/不完整/)
  })

  it('拒绝逐卷章数与总章数或卷数不一致', () => {
    const base = { seedSentence: 'x', genre: 'y', targetChapters: 15 }
    expect(() => finalizeSeed({ ...base, targetVolumes: 3, volumeChapterTargets: [5, 6, 4] })).not.toThrow()
    expect(() => finalizeSeed({ ...base, targetVolumes: 3, volumeChapterTargets: [5, 5] })).toThrow(/总和|应有/)
    expect(() => finalizeSeed({ ...base, targetVolumes: 2, volumeChapterTargets: [5, 5, 5] })).toThrow(/应有/)
  })
})

describe('explicitSeedConstraints', () => {
  it('从用户原话保留严格卷配额和每章字数', () => {
    expect(explicitSeedConstraints('全书严格 3 卷 15 章，每卷 5 章，每章约 1800 字')).toEqual({
      targetChapters: 15,
      targetWordsPerChapter: 1800,
      targetVolumes: 3,
      volumeChapterTargets: [5, 5, 5]
    })
  })

  it('用户显式数字覆盖模型擅自选择的默认值', () => {
    const merged = mergeExplicitSeedConstraints({
      seedSentence: '雨会记住名字',
      genre: '都市悬疑',
      targetChapters: 15,
      targetWordsPerChapter: 2500
    }, '开一本书，全书三卷十五章，每卷五章，每章一千八百字')
    expect(merged.targetWordsPerChapter).toBe(1800)
    expect(merged.targetVolumes).toBe(3)
    expect(merged.volumeChapterTargets).toEqual([5, 5, 5])
  })
})
