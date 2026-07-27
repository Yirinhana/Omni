import { describe, it, expect } from 'vitest'
import { normalizeForeshadowPlanOrder, normalizeSegmentRef } from './foreshadowPlanOrder'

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

/**
 * v51 实测新形态：模型把 plantAt 写成 "V1（第1卷第1章）" 而不是弧段 id "B1"，
 * 12 条伏笔 × 2 个字段 = 24 项校验全灭。prompt 里写着"如 B1"，模型照样换记法。
 *
 * 卷号 → 弧段是**有确定映射的**（卷纲的 segments 数组就写着本卷覆盖哪几段），
 * 所以这不是猜，是查表：V1 映射到第 1 卷 segments 的首段 / 末段。
 */
describe('normalizeSegmentRef', () => {
  const volumeSegments = [['B1', 'B2'], ['B3', 'B4'], ['B5']]

  it('把 V1 记法映射到该卷首段（埋设取首）', () => {
    expect(normalizeSegmentRef('V1（第1卷第1章）', volumeSegments, 'plant')).toBe('B1')
  })

  it('兑现取该卷末段（尽量晚）', () => {
    expect(normalizeSegmentRef('V2（第2卷第10章）', volumeSegments, 'payoff')).toBe('B4')
  })

  it('中文卷号也认', () => {
    expect(normalizeSegmentRef('第三卷', volumeSegments, 'plant')).toBe('B5')
  })

  it('本来就是合法段 id 的原样返回', () => {
    expect(normalizeSegmentRef('B3', volumeSegments, 'plant')).toBe('B3')
  })

  it('末卷原样保留', () => {
    expect(normalizeSegmentRef('末卷', volumeSegments, 'payoff')).toBe('末卷')
  })

  it('卷号超出范围时返回原值——不瞎映射', () => {
    expect(normalizeSegmentRef('V9', volumeSegments, 'plant')).toBe('V9')
  })

  it('完全认不出的原样返回，留给校验去报', () => {
    expect(normalizeSegmentRef('随便写的', volumeSegments, 'plant')).toBe('随便写的')
  })
})
