import { describe, it, expect } from 'vitest'
import { createPersistGuard } from './persistGuard'

/**
 * A2-1 状态文件瘦身。实测（15 章书）：缩进占 23.2%，章节正文只占 35%——
 * 65% 是 canon/卷纲/beatSheet/各类台账。所以"把正文移出主状态"没有想象中值钱，
 * 真正的杠杆是**写入体积 × 频率**（72 处 persistState 调用，每次全量写）。
 *
 * 这里做零风险的那一半：内容没变就不写。
 * 不做写入合并（debounce）——那会牺牲"kill exe 后最多丢一章"的既有保证，
 * 而那条保证是用户明确要求过的（memory: feedback_persistence_required）。
 */

describe('createPersistGuard', () => {
  it('首次写入必然放行', () => {
    const guard = createPersistGuard()
    expect(guard.shouldWrite('{"a":1}')).toBe(true)
  })

  it('内容未变时跳过——72 处调用里有相当一部分是无变化的连写', () => {
    const guard = createPersistGuard()
    guard.shouldWrite('{"a":1}')
    expect(guard.shouldWrite('{"a":1}')).toBe(false)
  })

  it('内容变了就写', () => {
    const guard = createPersistGuard()
    guard.shouldWrite('{"a":1}')
    expect(guard.shouldWrite('{"a":2}')).toBe(true)
  })

  it('变回旧内容也要写（不是只比上一次，是比"最后落盘的那次"）', () => {
    const guard = createPersistGuard()
    guard.shouldWrite('{"a":1}')
    guard.shouldWrite('{"a":2}')
    expect(guard.shouldWrite('{"a":1}')).toBe(true)
  })

  it('长度相同但内容不同必须能分辨（不能只比长度）', () => {
    const guard = createPersistGuard()
    guard.shouldWrite('{"a":1,"b":2}')
    expect(guard.shouldWrite('{"a":2,"b":1}')).toBe(true)
  })

  it('写失败后要能重写同样内容——不许因为"记过了"而永远跳过', () => {
    const guard = createPersistGuard()
    guard.shouldWrite('{"a":1}')
    guard.invalidate()   // 落盘失败时调用
    expect(guard.shouldWrite('{"a":1}')).toBe(true)
  })

  it('统计跳过次数，好知道这层到底省了多少', () => {
    const guard = createPersistGuard()
    guard.shouldWrite('x')
    guard.shouldWrite('x')
    guard.shouldWrite('x')
    expect(guard.skipped).toBe(2)
  })
})
