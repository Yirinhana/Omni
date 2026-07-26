import { describe, it, expect } from 'vitest'
import { capWorldStateLists, MAX_FORESHADOW_IN_PROMPT, MAX_KEY_ITEMS_IN_PROMPT } from './worldStateCap'

/**
 * 百万字体检 C：worldState 的 unresolved_foreshadowing 与 key_items 没有任何上限，
 * 档案师每章往里加，写到第 300 章时这两块会变成几百行注入每一章 prompt——
 * 不致命（1M 窗口撑得住）但烧钱且稀释注意力。
 * 这里只给"注入侧"加确定性上限；store 侧的滚动快照归 G7.8。
 */

const list = (n: number) => Array.from({ length: n }, (_, i) => `第${i + 1}章埋的伏笔`)
const items = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`物品${i + 1}`, '主角持有']))

describe('capWorldStateLists', () => {
  it('未超上限时内容原样保留', () => {
    const ws = { plot_state: '主线推进中', unresolved_foreshadowing: list(3), key_items: items(2) }
    const r = capWorldStateLists(ws)
    expect(r.state.unresolved_foreshadowing).toEqual(list(3))
    expect(r.state.key_items).toEqual(items(2))
    expect(r.omittedForeshadow).toBe(0)
    expect(r.omittedKeyItems).toBe(0)
  })

  it('伏笔超上限时保留最近的若干条', () => {
    const all = list(MAX_FORESHADOW_IN_PROMPT + 10)
    const r = capWorldStateLists({ unresolved_foreshadowing: all })
    expect(r.state.unresolved_foreshadowing).toHaveLength(MAX_FORESHADOW_IN_PROMPT)
    // 保留的是尾部（最近埋的），不是头部
    expect(r.state.unresolved_foreshadowing?.[MAX_FORESHADOW_IN_PROMPT - 1]).toBe(all[all.length - 1])
    expect(r.omittedForeshadow).toBe(10)
  })

  it('关键物品超上限时保留最后登记的若干个', () => {
    const all = items(MAX_KEY_ITEMS_IN_PROMPT + 5)
    const r = capWorldStateLists({ key_items: all })
    expect(Object.keys(r.state.key_items || {})).toHaveLength(MAX_KEY_ITEMS_IN_PROMPT)
    const keys = Object.keys(all)
    expect(r.state.key_items).toHaveProperty(keys[keys.length - 1])
    expect(r.omittedKeyItems).toBe(5)
  })

  it('不改动原对象（注入是只读视图，档案师的权威存档不能被截断）', () => {
    const ws = { unresolved_foreshadowing: list(MAX_FORESHADOW_IN_PROMPT + 3) }
    capWorldStateLists(ws)
    expect(ws.unresolved_foreshadowing).toHaveLength(MAX_FORESHADOW_IN_PROMPT + 3)
  })

  it('其余字段透传不动', () => {
    const r = capWorldStateLists({ plot_state: '主线', timeline_advance: '三日', resolved_foreshadowing: ['x'] })
    expect(r.state.plot_state).toBe('主线')
    expect(r.state.timeline_advance).toBe('三日')
    expect(r.state.resolved_foreshadowing).toEqual(['x'])
  })

  it('空或非对象输入不炸', () => {
    expect(capWorldStateLists(null).state).toEqual({})
    expect(capWorldStateLists(undefined).state).toEqual({})
    expect(capWorldStateLists('乱数据' as unknown).state).toEqual({})
  })
})
