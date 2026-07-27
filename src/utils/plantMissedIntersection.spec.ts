import { describe, it, expect } from 'vitest'
import { pickPlantChapter, buildPlantDirective, MAX_PLANTS_PER_VOLUME } from './plantMissedIntersection'

/**
 * 明暗线期4：卷末核销发现计划交汇点漏埋（v23 实测 V3 抓出 D7/D8 两处），
 * 此前只报告不补写——与 plotLine 抓出违规没人管属同一族病。
 *
 * 补写的最大风险是**改已成稿章会牵动下游因果链**。所以"补在哪一章"必须有安全规则：
 * 卷末核销时，越靠近卷尾的章下游越少、波及面越小；波及面超线就不补，留人工。
 * 宁可漏补，也不许为补一个交汇点把后面五章的因果搅乱。
 */

describe('pickPlantChapter', () => {
  // 本卷全局章号 11..15；某弧段覆盖 11-13
  const volumeChapters = [11, 12, 13, 14, 15]

  it('补在该弧段覆盖章里最靠后的一章（下游最少）', () => {
    const r = pickPlantChapter({ segmentChapters: [11, 12, 13], volumeChapters, maxDownstream: 3 })
    expect(r).toEqual({ chapter: 13 })
  })

  it('弧段就在卷尾时补最后一章，零下游', () => {
    const r = pickPlantChapter({ segmentChapters: [14, 15], volumeChapters, maxDownstream: 3 })
    expect(r).toEqual({ chapter: 15 })
  })

  it('波及面超过上限就不补——宁可漏补也不搅乱因果', () => {
    const r = pickPlantChapter({ segmentChapters: [11], volumeChapters, maxDownstream: 2 })
    expect(r).toHaveProperty('skip')
    expect((r as { skip: string }).skip).toContain('波及')
  })

  it('弧段不在本卷就不补', () => {
    const r = pickPlantChapter({ segmentChapters: [3, 4], volumeChapters, maxDownstream: 3 })
    expect(r).toHaveProperty('skip')
  })

  it('弧段章号为空时不补', () => {
    const r = pickPlantChapter({ segmentChapters: [], volumeChapters, maxDownstream: 3 })
    expect(r).toHaveProperty('skip')
  })

  it('本卷没有章时不补', () => {
    const r = pickPlantChapter({ segmentChapters: [11], volumeChapters: [], maxDownstream: 3 })
    expect(r).toHaveProperty('skip')
  })

  it('每卷补写次数有上限，防止一卷返工十遍', () => {
    expect(MAX_PLANTS_PER_VOLUME).toBeGreaterThan(0)
    expect(MAX_PLANTS_PER_VOLUME).toBeLessThanOrEqual(3)
  })
})

describe('buildPlantDirective', () => {
  const base = { eventId: 'D7', segmentId: 'B3', form: '暗示', note: '守卫长袖口沾着与档案室同款的油墨' }

  it('指令写清补什么、以什么形式露头', () => {
    const d = buildPlantDirective(base)
    expect(d).toContain('D7')
    expect(d).toContain('暗示')
    expect(d).toContain('守卫长袖口')
  })

  it('必须声明只加不改——已发生事件与章尾钩子不许动', () => {
    const d = buildPlantDirective(base)
    expect(d).toMatch(/已发生|不许改|不动|保留/)
  })

  it('必须提醒不许泄底（暗线红线）', () => {
    const d = buildPlantDirective(base)
    expect(d).toMatch(/真相|读者|不许点破|别写破/)
  })

  it('缺 note 时也能出可用指令', () => {
    const d = buildPlantDirective({ eventId: 'D8', segmentId: 'B4', form: '', note: '' })
    expect(d).toContain('D8')
    expect(d.length).toBeGreaterThan(50)
  })
})
