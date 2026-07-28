import { describe, it, expect } from 'vitest'
import { createConcurrencyGate, MAX_CONCURRENT_WRITERS } from './pipelineConcurrency'

/**
 * G8 期3 并发闸：多本书可以同时活着，但**同时调模型写正文的**必须有上限——
 * 设计稿 §3.2 定的是 ≤2。理由不是保守：DeepSeek/MiniMax 有账号级限流，
 * v50 实测一次 529 就够杀掉整本书；并发翻倍等于把限流概率也翻倍。
 *
 * 规划相位（定调/canon/卷纲）不占令牌——它们是一次性大调用、不连续，
 * 真正会打满配额的是逐章写作的长流。
 */
describe('createConcurrencyGate', () => {
  it('额度内立刻放行', async () => {
    const gate = createConcurrencyGate(2)
    const a = await gate.acquire('书甲')
    const b = await gate.acquire('书乙')
    expect(gate.active()).toEqual(['书甲', '书乙'])
    a.release()
    b.release()
    expect(gate.active()).toEqual([])
  })

  it('超额的排队，前面放手才轮到它', async () => {
    const gate = createConcurrencyGate(2)
    const a = await gate.acquire('甲')
    await gate.acquire('乙')
    let thirdIn = false
    const pending = gate.acquire('丙').then(t => { thirdIn = true; return t })
    await Promise.resolve()
    expect(thirdIn).toBe(false)
    expect(gate.waiting()).toEqual(['丙'])

    a.release()
    await pending
    expect(thirdIn).toBe(true)
    expect(gate.active()).toContain('丙')
  })

  it('先排队的先进（FIFO，不让后来的插队饿死前面的）', async () => {
    const gate = createConcurrencyGate(1)
    const a = await gate.acquire('甲')
    const order: string[] = []
    const p1 = gate.acquire('乙').then(t => { order.push('乙'); return t })
    const p2 = gate.acquire('丙').then(t => { order.push('丙'); return t })

    a.release()
    const t1 = await p1
    t1.release()
    await p2
    expect(order).toEqual(['乙', '丙'])
  })

  it('重复 release 不多还令牌（否则并发数会被悄悄突破）', async () => {
    const gate = createConcurrencyGate(1)
    const a = await gate.acquire('甲')
    a.release()
    a.release()
    let secondIn = false
    await gate.acquire('乙').then(() => { secondIn = true })
    expect(secondIn).toBe(true)
    // 甲的重复 release 不该让第三个也挤进来
    let thirdIn = false
    void gate.acquire('丙').then(() => { thirdIn = true })
    await Promise.resolve()
    await Promise.resolve()
    expect(thirdIn).toBe(false)
  })

  it('同一本书重复取令牌只占一个（续跑/返工不该自己挤自己）', async () => {
    const gate = createConcurrencyGate(2)
    await gate.acquire('甲')
    await gate.acquire('甲')
    expect(gate.active()).toEqual(['甲'])
  })

  /**
   * 审计 P3：同书重复 acquire 原来返回**独立令牌**，任一令牌 release
   * 都会把唯一的 holder 移掉——书还在写，闸位却被放了，别的书就能挤进来，
   * 并发上限形同虚设。原来那条测试只看了 active()，没验交错 release。
   */
  it('★ 重复 acquire 后交错 release：全部放手前不许让位', async () => {
    const gate = createConcurrencyGate(1)
    const first = await gate.acquire('甲')
    const second = await gate.acquire('甲')

    first.release()
    // 甲还持有第二个令牌（比如正文在写、返工又取了一次），闸位不能让出去
    expect(gate.active()).toEqual(['甲'])
    let intruded = false
    void gate.acquire('乙').then(() => { intruded = true })
    await Promise.resolve(); await Promise.resolve()
    expect(intruded).toBe(false)

    second.release()
    await Promise.resolve(); await Promise.resolve()
    expect(gate.active()).toEqual(['乙'])
  })

  it('同一令牌重复 release 不会多减引用计数', async () => {
    const gate = createConcurrencyGate(1)
    const first = await gate.acquire('甲')
    await gate.acquire('甲')
    first.release()
    first.release()   // 重复放手不该把第二个令牌的计数也吃掉
    expect(gate.active()).toEqual(['甲'])
  })

  it('默认上限是 2', () => {
    expect(MAX_CONCURRENT_WRITERS).toBe(2)
  })
})
