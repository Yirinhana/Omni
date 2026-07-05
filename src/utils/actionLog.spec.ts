import { describe, it, expect } from 'vitest'
import { coerceActions, appendActions, recentActionsFor, formatActionsForPrompt, type ActionLog } from './actionLog'

describe('coerceActions', () => {
  it('宽容解析档案师输出的行动数组', () => {
    const raw = [
      { who: '血鸦', action: '献祭村庄', immediateMotive: '需要血肉', condition: '找到无防备村庄', servesCore: '复活妻子' },
      { who: '', action: '无名行动' },   // 缺 who → 丢弃
      { who: '洛娅', action: '' }        // 缺 action → 丢弃
    ]
    const out = coerceActions(raw, 47)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ chapter: 47, who: '血鸦', action: '献祭村庄' })
  })
  it('非数组安全返回空', () => {
    expect(coerceActions(null, 1)).toEqual([])
    expect(coerceActions('x', 1)).toEqual([])
  })
})

describe('appendActions', () => {
  it('追加并保序', () => {
    let log: ActionLog = { entries: [] }
    log = appendActions(log, coerceActions([{ who: 'A', action: 'x' }], 1))
    log = appendActions(log, coerceActions([{ who: 'B', action: 'y' }], 2))
    expect(log.entries).toHaveLength(2)
    expect(log.entries[1].chapter).toBe(2)
  })
})

describe('recentActionsFor', () => {
  it('取指定角色最近 N 条（新在后）', () => {
    let log: ActionLog = { entries: [] }
    for (let ch = 1; ch <= 6; ch++) log = appendActions(log, coerceActions([{ who: ch % 2 ? '甲' : '乙', action: `act${ch}` }], ch))
    const got = recentActionsFor(log, ['甲'], 2)
    expect(got.map(a => a.action)).toEqual(['act3', 'act5'])
  })
  it('无匹配返回空', () => {
    expect(recentActionsFor({ entries: [] }, ['无'], 3)).toEqual([])
  })
})

describe('formatActionsForPrompt', () => {
  it('格式化含动机与章号', () => {
    const t = formatActionsForPrompt(coerceActions([{ who: '血鸦', action: '献祭村庄', immediateMotive: '需要血肉' }], 47))
    expect(t).toContain('第47章')
    expect(t).toContain('血鸦')
    expect(t).toContain('需要血肉')
  })
  it('空数组返回空串', () => {
    expect(formatActionsForPrompt([])).toBe('')
  })
})
