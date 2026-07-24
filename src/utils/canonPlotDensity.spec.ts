import { describe, it, expect } from 'vitest'
import {
  parseVolumeNumber,
  clampRevealByVolume,
  capIntersectionsPerSegment,
  resolveVolumeCount,
  normalizeCanonPlotDensity
} from './canonPlotDensity'
import type { DarkEvent, StoryCanon } from './storyCanon'

const dark = (id: string, segs: string[], revealBy?: string): DarkEvent => ({
  id,
  surface: `${id} 表面`,
  truth: `${id} 真相`,
  intersections: segs.map((s, i) => ({ withSegment: s, form: '直接碰撞', note: `${id}-${s}-${i}` })),
  mask: { readerSees: '见', readerBlind: '盲' },
  revealBy
})

describe('parseVolumeNumber', () => {
  it('阿拉伯数字', () => {
    expect(parseVolumeNumber('第6卷')).toBe(6)
    expect(parseVolumeNumber('约第15卷')).toBe(15)
    expect(parseVolumeNumber('第3卷')).toBe(3)
  })
  it('中文数字', () => {
    expect(parseVolumeNumber('第三卷')).toBe(3)
    expect(parseVolumeNumber('约第十卷')).toBe(10)
    expect(parseVolumeNumber('第十五卷')).toBe(15)
    expect(parseVolumeNumber('第二十一卷')).toBe(21)
  })
  it('无卷号 / 末卷返回 null', () => {
    expect(parseVolumeNumber('末卷')).toBeNull()
    expect(parseVolumeNumber(undefined)).toBeNull()
    expect(parseVolumeNumber('随剧情')).toBeNull()
  })
})

describe('clampRevealByVolume', () => {
  it('超出卷数夹到 maxVolume', () => {
    expect(clampRevealByVolume('第6卷', 3)).toBe('第3卷')
    expect(clampRevealByVolume('约第15卷', 3)).toBe('第3卷')
  })
  it('卷号在范围内原样保留', () => {
    expect(clampRevealByVolume('第3卷', 3)).toBe('第3卷')
    expect(clampRevealByVolume('约第2卷', 3)).toBe('约第2卷')
  })
  it('末卷 / 无卷号 / undefined 原样保留', () => {
    expect(clampRevealByVolume('末卷', 3)).toBe('末卷')
    expect(clampRevealByVolume(undefined, 3)).toBeUndefined()
    expect(clampRevealByVolume('随剧情揭示', 3)).toBe('随剧情揭示')
  })
  it('小于 1 夹到第1卷', () => {
    expect(clampRevealByVolume('第0卷', 3)).toBe('第1卷')
  })
})

describe('capIntersectionsPerSegment', () => {
  it('末章堆积被收口到上限（真实形态：事件各有早段可座落）', () => {
    // v27 病态：多个事件都把 B15 当交汇点之一，但各自另有早段——收口后 B15≤2
    const dl = [dark('D1', ['B9', 'B15']), dark('D2', ['B9', 'B15']), dark('D3', ['B10', 'B15']), dark('D4', ['B12', 'B15'])]
    const { darkLine, dropped } = capIntersectionsPerSegment(dl, 2)
    const b15 = darkLine.flatMap(d => d.intersections).filter(x => x.withSegment === 'B15').length
    expect(b15).toBe(2)
    expect(dropped).toBe(2)
    darkLine.forEach(d => expect(d.intersections.length).toBeGreaterThanOrEqual(1))
  })

  it('保证每个暗线事件至少留一个交汇点，优先挑未满段', () => {
    // D1/D2/D3 首选都在 B1（会撑满），但各自有一个别的段可退让
    const dl = [dark('D1', ['B1', 'B4']), dark('D2', ['B1', 'B5']), dark('D3', ['B1', 'B6'])]
    const { darkLine } = capIntersectionsPerSegment(dl, 2)
    // 每个事件都还有交汇点
    darkLine.forEach(d => expect(d.intersections.length).toBeGreaterThanOrEqual(1))
    const b1 = darkLine.flatMap(d => d.intersections).filter(x => x.withSegment === 'B1').length
    expect(b1).toBeLessThanOrEqual(2)
  })

  it('本就不超额的原样保留', () => {
    const dl = [dark('D1', ['B1', 'B2']), dark('D2', ['B3'])]
    const { darkLine, dropped } = capIntersectionsPerSegment(dl, 2)
    expect(dropped).toBe(0)
    expect(darkLine.flatMap(d => d.intersections).length).toBe(3)
  })

  it('单事件全部交汇挤在满段时仍保留其一（不判事件死刑）', () => {
    const dl = [dark('D1', ['B1']), dark('D2', ['B1']), dark('D3', ['B1', 'B1'])]
    const { darkLine } = capIntersectionsPerSegment(dl, 2)
    darkLine.forEach(d => expect(d.intersections.length).toBeGreaterThanOrEqual(1))
  })
})

describe('resolveVolumeCount', () => {
  it('优先 targetVolumes', () => {
    expect(resolveVolumeCount({ targetVolumes: 3, targetChapters: 15 })).toBe(3)
  })
  it('回退 volumeChapterTargets 长度', () => {
    expect(resolveVolumeCount({ volumeChapterTargets: [5, 5, 5, 5], targetChapters: 20 })).toBe(4)
  })
  it('最后按章数 /6 派生', () => {
    expect(resolveVolumeCount({ targetChapters: 15 })).toBe(3)
    expect(resolveVolumeCount({ targetChapters: 60 })).toBe(10)
  })
})

describe('normalizeCanonPlotDensity', () => {
  const baseCanon = (): StoryCanon => ({
    version: 2, updatedAt: '', protagonist: '甲', cards: [], roster: [],
    mysteries: [
      { question: 'Q1', answer: 'A1', revealBy: '第5卷' },
      { question: 'Q2', answer: 'A2', revealBy: '第2卷' }
    ],
    endingDirection: '', ledger: [],
    darkLine: [dark('D1', ['B15', 'B15', 'B15'], '第12卷'), dark('D2', ['B15'], '第3卷')]
  })

  it('夹 mysteries 与 darkLine 的 revealBy 到卷数上限', () => {
    const r = normalizeCanonPlotDensity(baseCanon(), { maxVolume: 3, maxPerSegment: 2 })
    expect(r.canon.mysteries[0].revealBy).toBe('第3卷')
    expect(r.canon.mysteries[1].revealBy).toBe('第2卷')
    expect(r.canon.darkLine![0].revealBy).toBe('第3卷')
    expect(r.clampedRevealBy).toBe(2)
  })

  it('稀释交汇点密度并计数', () => {
    const r = normalizeCanonPlotDensity(baseCanon(), { maxVolume: 3, maxPerSegment: 2 })
    const b15 = r.canon.darkLine!.flatMap(d => d.intersections).filter(x => x.withSegment === 'B15').length
    expect(b15).toBe(2)
    expect(r.droppedIntersections).toBe(2)
  })

  it('不改动入参（纯函数）', () => {
    const c = baseCanon()
    normalizeCanonPlotDensity(c, { maxVolume: 3, maxPerSegment: 2 })
    expect(c.mysteries[0].revealBy).toBe('第5卷')
    expect(c.darkLine![0].intersections.length).toBe(3)
  })

  it('无 darkLine 的旧 canon 只夹 revealBy 不报错', () => {
    const c = baseCanon()
    delete c.darkLine
    const r = normalizeCanonPlotDensity(c, { maxVolume: 3, maxPerSegment: 2 })
    expect(r.droppedIntersections).toBe(0)
    expect(r.canon.mysteries[0].revealBy).toBe('第3卷')
  })
})
