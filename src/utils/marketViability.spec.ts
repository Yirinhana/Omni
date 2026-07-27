import { describe, it, expect } from 'vitest'
import { scoreViability, formatViabilityForPrompt, parseRankingDigest, type RankingDigest } from './marketViability'

/**
 * B2-5 榜单驱动的选题可行性打分（对标须弥）。
 * 现有采风使能扫榜（G10 已采纳）但只出综述不出分——竞技场三强决赛时，
 * 公子只能凭"哪个听起来更带感"选，缺一维市场侧的参考。
 *
 * **红线：这是给公子的参考，不是自动裁决。** 打分只作为竞技场的一列信息呈现，
 * 绝不参与 recommended 的计算——网文的赢面从来不是数据算出来的，
 * 让分数替人拍板等于把最该由作者决定的事交给了榜单。
 */

const digest: RankingDigest = {
  hotGenres: ['废土求生', '系统流', '规则怪谈'],
  crowdedGenres: ['废土求生', '都市赘婿'],
  provenHooks: ['开局绝境反杀', '身份反差', '信息差碾压'],
  updatedAt: '2026-07-27'
}

describe('scoreViability', () => {
  it('题材在热榜上加分', () => {
    const hot = scoreViability({ name: '甲', pitch: '废土求生 + 记忆碎片' }, digest)
    const cold = scoreViability({ name: '乙', pitch: '田园种菜日常' }, digest)
    expect(hot.score!).toBeGreaterThan(cold.score!)
    expect(hot.reasons.join('')).toContain('废土求生')
  })

  it('题材拥挤要扣分——热和挤是两回事', () => {
    const crowded = scoreViability({ name: '甲', pitch: '废土求生' }, digest)
    const hotNotCrowded = scoreViability({ name: '乙', pitch: '规则怪谈' }, digest)
    expect(hotNotCrowded.score!).toBeGreaterThan(crowded.score!)
    expect(crowded.reasons.join('')).toMatch(/拥挤|挤/)
  })

  it('命中已验证钩子加分', () => {
    const withHook = scoreViability({ name: '甲', pitch: '开局绝境反杀，一路碾压' }, digest)
    expect(withHook.reasons.join('')).toContain('开局绝境反杀')
  })

  it('分数落在 0-100 之间', () => {
    for (const pitch of ['', '废土求生 系统流 规则怪谈 开局绝境反杀 身份反差 信息差碾压', '毫不相干的东西']) {
      const r = scoreViability({ name: 'x', pitch }, digest)
      expect(r.score!).toBeGreaterThanOrEqual(0)
      expect(r.score!).toBeLessThanOrEqual(100)
    }
  })

  it('没有榜单数据时返回未知而不是瞎猜', () => {
    const r = scoreViability({ name: 'x', pitch: '废土求生' }, null)
    expect(r.score).toBeNull()
    expect(r.reasons.join('')).toMatch(/没有|未采/)
  })

  it('每条加减分都要给出理由——不许出黑箱分数', () => {
    const r = scoreViability({ name: '甲', pitch: '废土求生 开局绝境反杀' }, digest)
    expect(r.reasons.length).toBeGreaterThan(0)
    for (const reason of r.reasons) expect(reason.length).toBeGreaterThan(4)
  })
})

describe('formatViabilityForPrompt', () => {
  it('明确标注这是参考不是裁决', () => {
    const text = formatViabilityForPrompt([
      { name: '甲', score: 70, reasons: ['命中热门题材：废土求生'] }
    ])
    expect(text).toMatch(/参考|不作裁决|不替/)
  })

  it('空清单返回空串', () => {
    expect(formatViabilityForPrompt([])).toBe('')
  })

  it('分数未知也照样列出，不假装有分', () => {
    const text = formatViabilityForPrompt([{ name: '甲', score: null, reasons: ['尚未采风'] }])
    expect(text).toContain('甲')
    expect(text).toMatch(/未知|尚未/)
  })
})

describe('parseRankingDigest', () => {
  it('解析采风使的榜单综述', () => {
    const d = parseRankingDigest(JSON.stringify(digest))
    expect(d?.hotGenres).toContain('系统流')
  })

  it('坏数据返回 null 而不是空壳——空壳会让打分假装有依据', () => {
    expect(parseRankingDigest('')).toBeNull()
    expect(parseRankingDigest('不是 json')).toBeNull()
    expect(parseRankingDigest('{}')).toBeNull()
  })
})
