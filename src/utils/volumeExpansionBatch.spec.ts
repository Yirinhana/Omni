import { describe, it, expect } from 'vitest'
import { planExpansionBatches, mergeExpandedBatches, DEFAULT_MAX_CHAPTERS_PER_BATCH } from './volumeExpansionBatch'

/**
 * 百万字阻断 A：卷展开一次调用要产出整卷全部章纲，maxTokens 32768 装不下。
 * 400 章书按"少卷大卷"切 3-4 卷 → 每卷 100-133 章，单章章纲带 beatSheet 约 300-400 token
 * → 45K token 远超上限，书死在卷一展开（少交 >20% 直接 throw，两次失败 phase=error）。
 * 这是 G13 少卷大卷 × G7.6 beatSheet 的乘积回归：v0.5.2 那次 800 章实跑能过，
 * 是因为当年的章纲没有 beats/conflictSides，单章才 ~100 token。
 */

describe('planExpansionBatches', () => {
  it('小卷一批到底（15 章测试书不受影响）', () => {
    expect(planExpansionBatches(5)).toEqual([{ start: 1, count: 5 }])
  })

  it('恰好等于单批上限时仍是一批', () => {
    const batches = planExpansionBatches(DEFAULT_MAX_CHAPTERS_PER_BATCH)
    expect(batches).toHaveLength(1)
  })

  it('超过上限就拆批，每批都不超上限', () => {
    const batches = planExpansionBatches(130)
    expect(batches.length).toBeGreaterThan(1)
    for (const b of batches) expect(b.count).toBeLessThanOrEqual(DEFAULT_MAX_CHAPTERS_PER_BATCH)
  })

  it('批次连续覆盖整卷，无重叠无缺口', () => {
    const batches = planExpansionBatches(130)
    expect(batches.reduce((s, b) => s + b.count, 0)).toBe(130)
    let expected = 1
    for (const b of batches) {
      expect(b.start).toBe(expected)
      expected += b.count
    }
  })

  it('均分而不是塞满前几批——避免尾批只剩一两章', () => {
    // 130 / 25：塞满会得到 25×5 + 5（尾批 5 章，承接与收尾都难写）
    const batches = planExpansionBatches(130, 25)
    const min = Math.min(...batches.map(b => b.count))
    const max = Math.max(...batches.map(b => b.count))
    expect(max - min).toBeLessThanOrEqual(1)
  })

  it('自定义上限生效', () => {
    const batches = planExpansionBatches(10, 4)
    expect(batches).toHaveLength(3)
    for (const b of batches) expect(b.count).toBeLessThanOrEqual(4)
  })

  it('章数非法时返回空批次表', () => {
    expect(planExpansionBatches(0)).toEqual([])
    expect(planExpansionBatches(-3)).toEqual([])
  })
})

describe('mergeExpandedBatches', () => {
  const ch = (number: number, title: string) => ({ number, title })

  it('按批次顺序拼接', () => {
    const out = mergeExpandedBatches([[ch(1, '甲'), ch(2, '乙')], [ch(1, '丙')]])
    expect(out.map(c => c.title)).toEqual(['甲', '乙', '丙'])
  })

  it('章号跨批连续重排（各批自报的 number 都从 1 起，不重排会撞号）', () => {
    const out = mergeExpandedBatches([[ch(1, '甲'), ch(2, '乙')], [ch(1, '丙'), ch(2, '丁')]])
    expect(out.map(c => c.number)).toEqual([1, 2, 3, 4])
  })

  it('空批次跳过，不留空洞', () => {
    const out = mergeExpandedBatches([[ch(1, '甲')], [], [ch(1, '乙')]])
    expect(out.map(c => c.number)).toEqual([1, 2])
  })

  it('全空时返回空数组', () => {
    expect(mergeExpandedBatches([[], []])).toEqual([])
  })
})
