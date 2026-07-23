import { describe, expect, it } from 'vitest'
import { assessChapterSurfaceQuality, countProseCharacters, findOpeningDuplicate } from './chapterSurfaceQuality'

const paragraph = (index: number) => `这是第${index}个用于验证自然段节奏的完整叙述句，承载一个清楚动作。`

describe('chapter surface quality', () => {
  it('只拦截章首对上章结尾的足长原文复制', () => {
    const previous = `前文。${'脚步声消失在走廊尽头，雨声又压了下来。'}`
    expect(findOpeningDuplicate(previous, '脚步声消失在走廊尽头，雨声又压了下来。她继续向前。')).toContain('脚步声消失在走廊尽头')
    expect(findOpeningDuplicate(previous, '她推开下一扇门，走廊的灯忽然灭了。')).toBe('')
  })

  it('min/max 是最终硬区间，不再二次放宽', () => {
    const short = assessChapterSurfaceQuality('甲'.repeat(1439), 1440, 2160)
    const exact = assessChapterSurfaceQuality('甲'.repeat(1440), 1440, 2160)
    const long = assessChapterSurfaceQuality('甲'.repeat(2161), 1440, 2160)
    expect(short.wordsInRange).toBe(false)
    expect(short.wordDistance).toBe(1)
    expect(exact.wordsInRange).toBe(true)
    expect(long.wordsInRange).toBe(false)
    expect(long.wordDistance).toBe(1)
  })

  it('字数只统计可见字符，不让短段排版虚增字数', () => {
    expect(countProseCharacters('甲乙\n\n  丙丁\r\n')).toBe(4)
    expect(assessChapterSurfaceQuality('甲'.repeat(720) + '\n\n'.repeat(200) + '乙'.repeat(720), 1440, 2160).wordsInRange).toBe(true)
  })

  it('终末口径同时覆盖字数、碎片瀑布和否定肯定变体', () => {
    const fragmented = Array.from({ length: 24 }, (_, index) => `短句${index}。`).join('\n\n')
    const content = `${fragmented}\n\n声音不是耳朵听见的，是从墙里传出来的。`
    const report = assessChapterSurfaceQuality(content, 20, 2000)
    expect(report.wordsInRange).toBe(true)
    expect(report.rhythm.fragmented).toBe(true)
    expect(report.contrastFrames).toHaveLength(1)
    expect(report.failureCount).toBe(2)
  })

  it('自然长短段且没有模板句时可以提交', () => {
    const content = Array.from({ length: 24 }, (_, index) => paragraph(index)).join('\n\n')
    const report = assessChapterSurfaceQuality(content, 300, 2000)
    expect(report.failureCount).toBe(0)
    expect(report.score).toBeLessThan(1_000_000)
  })
})
