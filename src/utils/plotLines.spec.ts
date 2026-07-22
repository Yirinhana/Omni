import { describe, it, expect } from 'vitest'
import { checkPlotLines } from './plotLines'
import { createEmptyCanon, type StoryCanon, type BrightSegment, type DarkEvent } from './storyCanon'

// 造一份全合规的 canon：默认值即过全部校验，按用例覆盖差异字段
function seg(id: string, patch: Partial<BrightSegment> = {}): BrightSegment {
  return {
    id, goal: `目标${id}`, actions: `行动${id}`, result: `结果${id}`,
    stateDelta: { 地位: `变化${id}` }, readerEvents: [`事件${id}`],
    ...patch
  }
}

function ev(id: string, patch: Partial<DarkEvent> = {}): DarkEvent {
  return {
    id, surface: `表面${id}`, truth: `真相${id}`,
    intersections: [{ withSegment: 'B1', form: '暗示', note: '借一句闲谈露头' }],
    mask: { readerSees: `可见${id}`, readerBlind: `不可见${id}` },
    servesCondition: '集齐三件信物',
    ...patch
  }
}

function canon(patch: Partial<StoryCanon> = {}): StoryCanon {
  const c = createEmptyCanon()
  c.endingPlan = { finalState: '终局', cost: '代价', conditionList: ['集齐三件信物'] }
  c.brightLine = [seg('B1'), seg('B2')]
  c.darkLine = [ev('D1')]
  return { ...c, ...patch }
}

describe('checkPlotLines', () => {
  it('全合规的 canon 返回空违规列表', () => {
    expect(checkPlotLines(canon())).toEqual([])
  })

  it('旧 canon（无 brightLine/darkLine 字段）跳过校验，向后兼容', () => {
    const c = canon({ brightLine: undefined, darkLine: undefined })
    expect(checkPlotLines(c)).toEqual([])
  })

  it('明线书为空数组判违规', () => {
    const v = checkPlotLines(canon({ brightLine: [], darkLine: undefined }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('明线书为空')
  })

  it('明线段四维全空判真空段', () => {
    const v = checkPlotLines(canon({ brightLine: [seg('B1', { stateDelta: {} }), seg('B2')] }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('B1')
    expect(v[0]).toContain('真空段')
  })

  it('相邻段 result 与下段 goal 逐字相同判违规（含仅差空白）', () => {
    const v = checkPlotLines(canon({
      brightLine: [seg('B1', { result: '站稳脚跟' }), seg('B2', { goal: '站稳 脚跟' })]
    }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('B2')
    expect(v[0]).toContain('逐字相同')
  })

  it('暗线事件没有交汇点判违规', () => {
    const v = checkPlotLines(canon({ darkLine: [ev('D1', { intersections: [] })] }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('D1')
    expect(v[0]).toContain('没有交汇点')
  })

  it('交汇点 withSegment 匹配不到明线段 id 判违规', () => {
    const v = checkPlotLines(canon({
      darkLine: [ev('D1', { intersections: [{ withSegment: 'B9', form: '暗示', note: '露头' }] })]
    }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('B9')
    expect(v[0]).toContain('匹配不到')
  })

  it('遮罩 readerSees 或 readerBlind 为空判违规', () => {
    const v = checkPlotLines(canon({ darkLine: [ev('D1', { mask: { readerSees: '  ', readerBlind: '不可见' } })] }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('遮罩不完整')
  })

  it('readerSees 与 readerBlind 内容相同判"可见即全泄"', () => {
    const v = checkPlotLines(canon({ darkLine: [ev('D1', { mask: { readerSees: '同一句话', readerBlind: '同一句话' } })] }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('可见即全泄')
  })

  it('truth 与 readerSees 逐字相同判违规（读者可见层≠真相层）', () => {
    const v = checkPlotLines(canon({
      darkLine: [ev('D1', { truth: '他是卧底', mask: { readerSees: '他是卧底', readerBlind: '动机未明' } })]
    }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('真相层')
  })

  it('终局条件无暗线事件服务判闭环断裂（servesCondition 空白归一后仍匹配不上）', () => {
    const v = checkPlotLines(canon({ darkLine: [ev('D1', { servesCondition: '别的条件' })] }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('集齐三件信物')
    expect(v[0]).toContain('闭环断裂')
  })

  it('servesCondition 与条件仅差空白算覆盖（空白归一）', () => {
    const v = checkPlotLines(canon({ darkLine: [ev('D1', { servesCondition: '集齐 三件 信物' })] }))
    expect(v).toEqual([])
  })
})
