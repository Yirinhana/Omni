import { describe, expect, it } from 'vitest'
import { analyzeProseRhythm } from './proseRhythm'

describe('analyzeProseRhythm', () => {
  it('正常的一两句短段落不会误判', () => {
    const paragraphs = Array.from({ length: 30 }, (_, index) =>
      index % 3 === 0
        ? '“这句话虽然简短，但它在推动人物之间的冲突。”'
        : `沈照把第${index}页档案压平，纸角那道雨痕正好穿过两个陌生名字。`
    )
    const report = analyzeProseRhythm(paragraphs.join('\n\n'))
    expect(report.fragmented).toBe(false)
    expect(report.maxConsecutiveShortNarrative).toBe(0)
  })

  it('连续碎句瀑布会判为机械化', () => {
    const content = Array.from({ length: 30 }, (_, index) =>
      ['她知道。', '雨还在下。', '没人回头。', `门开了${index}次。`][index % 4]
    ).join('\n\n')
    const report = analyzeProseRhythm(content)
    expect(report.fragmented).toBe(true)
    expect(report.shortNarrativeRatio).toBe(1)
    expect(report.maxConsecutiveShortNarrative).toBe(30)
    expect(report.sample.length).toBeLessThanOrEqual(5)
  })

  it('短对白不计入叙述碎句并打断连排', () => {
    const content = Array.from({ length: 24 }, (_, index) =>
      index % 2 === 0 ? '“走吗？”' : '她把浸湿的档案装进防水袋，确认封口后才起身。'
    ).join('\n\n')
    const report = analyzeProseRhythm(content)
    expect(report.fragmented).toBe(false)
    expect(report.shortNarrativeCount).toBe(0)
  })
})
