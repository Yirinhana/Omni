import { describe, it, expect } from 'vitest'
import { createBestDraftTracker } from './bestDraftTracker'

/**
 * v53 实测暴露的真 bug（三审并发重构自己引入的）：合并返工会把**更差的稿**当成最终稿。
 *
 * 原写法让一个 `best` 变量身兼两职——既当"迄今最优稿"，又当"下一轮的输入"。
 * 返工产出的新稿直接赋给 best，下一轮若评分更差，`score < bestScore` 不成立，
 * best 就停在那份更差的稿上；而随稿返回的审计结果仍来自旧稿，
 * 于是留档描述的根本不是保存下来的那一稿。
 *
 * 这与 v48 在拷问循环里修过的是同一类错：**"最优稿"和"下一轮输入"必须是两个变量**。
 */
describe('createBestDraftTracker', () => {
  it('第一稿自动成为最优', () => {
    const t = createBestDraftTracker('初稿')
    t.observe('初稿', 10, { note: 'a' })
    expect(t.best()).toBe('初稿')
    expect(t.bestPayload()).toEqual({ note: 'a' })
  })

  it('更差的返工稿不许顶掉最优稿（本 bug 的回归测试）', () => {
    const t = createBestDraftTracker('初稿')
    t.observe('初稿', 10, { note: '初稿审计' })
    t.rework('返工稿')                 // 下一轮的输入换了，但最优稿不该动
    expect(t.nextInput()).toBe('返工稿')
    expect(t.best()).toBe('初稿')

    t.observe('返工稿', 20, { note: '返工稿审计' })   // 更差
    expect(t.best()).toBe('初稿')
    expect(t.bestPayload()).toEqual({ note: '初稿审计' })
  })

  it('更好的返工稿才顶上去，审计结果跟着一起换', () => {
    const t = createBestDraftTracker('初稿')
    t.observe('初稿', 10, { note: '初稿审计' })
    t.rework('返工稿')
    t.observe('返工稿', 3, { note: '返工稿审计' })
    expect(t.best()).toBe('返工稿')
    expect(t.bestPayload()).toEqual({ note: '返工稿审计' })
  })

  it('持平不换稿（省一次无谓的改动，与 pickCleanerDraft 同一把尺）', () => {
    const t = createBestDraftTracker('初稿')
    t.observe('初稿', 5, { note: 'a' })
    t.rework('返工稿')
    t.observe('返工稿', 5, { note: 'b' })
    expect(t.best()).toBe('初稿')
  })

  it('返工没被复核就结束时，最优稿仍是上一份被复核过的（不返回没验过的稿）', () => {
    const t = createBestDraftTracker('初稿')
    t.observe('初稿', 4, { note: 'a' })
    t.rework('没来得及复核的稿')
    expect(t.best()).toBe('初稿')
  })

  it('如实记录返工轮数（留档要能事后判返工到底跑没跑）', () => {
    const t = createBestDraftTracker('初稿')
    t.observe('初稿', 9, {})
    expect(t.reworkRounds()).toBe(0)
    t.rework('二稿'); t.observe('二稿', 4, {})
    t.rework('三稿'); t.observe('三稿', 2, {})
    expect(t.reworkRounds()).toBe(2)
  })

  it('一次都没复核过时回落到初始稿，不炸', () => {
    const t = createBestDraftTracker('初稿')
    expect(t.best()).toBe('初稿')
    expect(t.bestPayload()).toBeNull()
  })
})
