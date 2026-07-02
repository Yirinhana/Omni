import { describe, it, expect } from 'vitest'
import { resolveNovelMode, assertOutlineCoverage } from './autoNovelGuards'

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
