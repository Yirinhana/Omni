import { describe, it, expect } from 'vitest'
import { resolveNovelMode, assertOutlineCoverage, clampActsToTarget, shouldGateAfterChapter } from './autoNovelGuards'

describe('resolveNovelMode', () => {
  it('等于阈值及以下走短篇', () => {
    expect(resolveNovelMode(30, 30)).toBe('short')
    expect(resolveNovelMode(3, 30)).toBe('short')
  })
  it('超过阈值走长篇', () => {
    expect(resolveNovelMode(31, 30)).toBe('long')
    expect(resolveNovelMode(800, 30)).toBe('long')
  })
})

describe('assertOutlineCoverage', () => {
  it('达到目标 80% 不抛', () => {
    expect(() => assertOutlineCoverage(640, 800)).not.toThrow()
    expect(() => assertOutlineCoverage(36, 36)).not.toThrow()
    expect(() => assertOutlineCoverage(24, 30)).not.toThrow()
  })
  it('低于 80% 抛错，消息含实际章数和目标', () => {
    expect(() => assertOutlineCoverage(36, 800)).toThrow(/36[\s\S]*800/)
    expect(() => assertOutlineCoverage(23, 30)).toThrow()
  })
})

describe('clampActsToTarget', () => {
  const acts = [
    { title: 'a', chapters: [1, 2, 3, 4, 5] },
    { title: 'b', chapters: [6, 7, 8, 9, 10] },
    { title: 'c', chapters: [11, 12, 13, 14, 15, 16] }
  ]
  it('多交章截取到目标数（黑盒实测要 3 章编剧给了 16 章照跑）', () => {
    const clamped = clampActsToTarget(acts, 3)
    expect(clamped).toHaveLength(1)
    expect(clamped[0].chapters).toEqual([1, 2, 3])
  })
  it('跨卷截取', () => {
    const clamped = clampActsToTarget(acts, 7)
    expect(clamped).toHaveLength(2)
    expect(clamped[1].chapters).toEqual([6, 7])
  })
  it('不超目标时原样返回', () => {
    expect(clampActsToTarget(acts, 16)).toHaveLength(3)
    expect(clampActsToTarget(acts, 99).flatMap(a => a.chapters)).toHaveLength(16)
  })
})

describe('shouldGateAfterChapter', () => {
  it('卷末章且后面还有章且开关开 → true', () => {
    expect(shouldGateAfterChapter(79, 80, 79, 800, true)).toBe(true)
  })
  it('开关关 → false', () => {
    expect(shouldGateAfterChapter(79, 80, 79, 800, false)).toBe(false)
  })
  it('非卷末章 → false', () => {
    expect(shouldGateAfterChapter(40, 80, 40, 800, true)).toBe(false)
  })
  it('全书最后一章 → false（走 completed，不停靠）', () => {
    expect(shouldGateAfterChapter(79, 80, 799, 800, true)).toBe(false)
  })
  it('卷长为 0 → false', () => {
    expect(shouldGateAfterChapter(0, 0, 10, 800, true)).toBe(false)
  })
})
