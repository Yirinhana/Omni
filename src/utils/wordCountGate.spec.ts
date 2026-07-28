import { describe, it, expect } from 'vitest'
import { inWordRange, pickCloserToTarget, buildWordCountDirective } from './wordCountGate'

/**
 * 番外的字数区间只进了 prompt，程序端只拦 `<200 字`（2026-07-28 审计 P2）。
 * 而主管线早有硬闸：区间外带具体反馈返工，取最接近区间的稿——
 * 本项目反复验证过「prompt 层约束字数无效」（v53 拍预算 2.27x、v55 越界 4/15）。
 * 番外只有 2-3 章，单章写飞的代价比正文更大。
 *
 * 这里把判定与择稿抽成纯函数，主管线与番外共用同一把尺。
 */
describe('inWordRange', () => {
  it('区间内为真，两端含', () => {
    expect(inWordRange(1760, 1760, 2640)).toBe(true)
    expect(inWordRange(2640, 1760, 2640)).toBe(true)
    expect(inWordRange(2200, 1760, 2640)).toBe(true)
  })
  it('区间外为假', () => {
    expect(inWordRange(1759, 1760, 2640)).toBe(false)
    expect(inWordRange(2641, 1760, 2640)).toBe(false)
  })
})

describe('pickCloserToTarget', () => {
  const R = { min: 1760, max: 2640 }

  it('★ 都在区间外时取更接近区间的那稿', () => {
    // 3900 超上限 1260；1700 差下限 60 —— 后者更接近
    expect(pickCloserToTarget(3900, 1700, R)).toBe('candidate')
  })

  it('已在区间内就不换稿（别为了更居中而多改一遍）', () => {
    expect(pickCloserToTarget(2000, 2200, R)).toBe('current')
  })

  it('原稿在外、新稿在内 → 换', () => {
    expect(pickCloserToTarget(3000, 2100, R)).toBe('candidate')
  })

  it('原稿在内、新稿在外 → 不换', () => {
    expect(pickCloserToTarget(2100, 3000, R)).toBe('current')
  })

  it('偏离一样多时沿用原稿（持平不换，与项目其它返工闸同一把尺）', () => {
    expect(pickCloserToTarget(1700, 2700, R)).toBe('current')
  })
})

describe('buildWordCountDirective', () => {
  it('写多了要说清超了多少、砍哪儿', () => {
    const d = buildWordCountDirective(3900, { min: 1760, max: 2640 })
    expect(d).toContain('3900')
    expect(d).toContain('1760-2640')
    expect(d).toMatch(/删|砍|压/)
  })

  it('写少了要说清缺多少、往哪儿补', () => {
    const d = buildWordCountDirective(900, { min: 1760, max: 2640 })
    expect(d).toContain('900')
    expect(d).toMatch(/补|展开|扩/)
  })

  it('不许靠注水凑字数——这条要写进指令', () => {
    expect(buildWordCountDirective(900, { min: 1760, max: 2640 })).toMatch(/注水|重复|拖沓|凑/)
  })
})
