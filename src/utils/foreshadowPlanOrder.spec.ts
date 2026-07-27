import { describe, it, expect } from 'vitest'
import { normalizeForeshadowPlanOrder } from './foreshadowPlanOrder'

/**
 * v50 实测 plotLine 违规之一：「伏笔计划 F8 时序倒置：plantAt=B5 必须严格早于 payoffAt=B5」。
 * 埋设与兑现落在同一弧段 = 退化伏笔（读者还没忘就揭了，等于没埋）。
 *
 * 这条规则 canon prompt 里写过两遍，模型照样犯——因为它要跨数组记账。
 * 跨字段记账这类事**程序能确定性判死，就不该丢给模型**（同 canonGuard 的思路）：
 * 埋设段之后还有段就把兑现顺延一段；已经是最后一段就顺延到末卷。
 */

const segs = ['B1', 'B2', 'B3', 'B4', 'B5']

describe('normalizeForeshadowPlanOrder', () => {
  it('埋设与兑现同段时把兑现顺延一段', () => {
    const { plan, fixed } = normalizeForeshadowPlanOrder(
      [{ content: 'x', plantAt: 'B2', payoffAt: 'B2' }], segs
    )
    expect(plan[0].payoffAt).toBe('B3')
    expect(fixed).toBe(1)
  })

  it('兑现早于埋设也要顺延（倒置的更严重）', () => {
    const { plan } = normalizeForeshadowPlanOrder(
      [{ content: 'x', plantAt: 'B4', payoffAt: 'B2' }], segs
    )
    expect(plan[0].payoffAt).toBe('B5')
  })

  it('埋在最后一段时兑现落到末卷', () => {
    const { plan } = normalizeForeshadowPlanOrder(
      [{ content: 'x', plantAt: 'B5', payoffAt: 'B5' }], segs
    )
    expect(plan[0].payoffAt).toBe('末卷')
  })

  it('本来就合法的一律不动', () => {
    const input = [{ content: 'x', plantAt: 'B1', payoffAt: 'B4' }]
    const { plan, fixed } = normalizeForeshadowPlanOrder(input, segs)
    expect(plan[0].payoffAt).toBe('B4')
    expect(fixed).toBe(0)
  })

  it('兑现写「末卷」的原样保留（那是合法的最终收束）', () => {
    const { plan, fixed } = normalizeForeshadowPlanOrder(
      [{ content: 'x', plantAt: 'B2', payoffAt: '末卷' }], segs
    )
    expect(plan[0].payoffAt).toBe('末卷')
    expect(fixed).toBe(0)
  })

  it('引用了不存在的弧段时不瞎改——留给校验去报，别掩盖问题', () => {
    const { plan, fixed } = normalizeForeshadowPlanOrder(
      [{ content: 'x', plantAt: 'B9', payoffAt: 'B9' }], segs
    )
    expect(plan[0].payoffAt).toBe('B9')
    expect(fixed).toBe(0)
  })

  it('空计划表与空弧段表都不炸', () => {
    expect(normalizeForeshadowPlanOrder([], segs).plan).toEqual([])
    expect(normalizeForeshadowPlanOrder([{ content: 'x', plantAt: 'B1', payoffAt: 'B1' }], []).fixed).toBe(0)
  })

  it('不改动入参（纯函数）', () => {
    const input = [{ content: 'x', plantAt: 'B2', payoffAt: 'B2' }]
    normalizeForeshadowPlanOrder(input, segs)
    expect(input[0].payoffAt).toBe('B2')
  })
})
