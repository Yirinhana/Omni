import { describe, expect, it } from 'vitest'
import { blockingConsistencyIssues, parseConsistencyAudit } from './consistencyAuditResult'

const chapter = '那颗兽核三天前就已经入体了，倒计时刻在他的视网膜上。\n他伸手摸进口袋，那颗暗金色珠子还在，微微发热。\n雷横笑了。「交出兽核，我饶你不死。」'

describe('parseConsistencyAudit', () => {
  it('两句引证都在正文 → 采信（兽核入体又在口袋=物件状态矛盾）', () => {
    const result = parseConsistencyAudit({
      issues: [{
        severity: 'high',
        problem: '兽核先入体吸收，后又出现在口袋里',
        quoteA: '那颗兽核三天前就已经入体了',
        quoteB: '那颗暗金色珠子还在，微微发热'
      }]
    }, chapter)
    expect(result).not.toBeNull()
    expect(result!.ok).toBe(false)
    expect(blockingConsistencyIssues(result!)).toHaveLength(1)
  })

  it('引证有一处不在正文（编造）→ 整体不可采信', () => {
    expect(parseConsistencyAudit({
      issues: [{
        severity: 'high', problem: '编造的矛盾',
        quoteA: '那颗兽核三天前就已经入体了',
        quoteB: '他把第二颗兽核吞了下去'
      }]
    }, chapter)).toBeNull()
  })

  it('引证标点差异经骨架匹配仍可采信', () => {
    const result = parseConsistencyAudit({
      issues: [{
        severity: 'medium', problem: '测试',
        quoteA: '兽核三天前就已经入体了',
        quoteB: '珠子还在微微发热'
      }]
    }, chapter)
    expect(result).not.toBeNull()
  })

  it('引证超长/过短 → null', () => {
    expect(parseConsistencyAudit({
      issues: [{ severity: 'low', problem: 'x', quoteA: '短', quoteB: '那颗暗金色珠子还在，微微发热' }]
    }, chapter)).toBeNull()
  })

  it('空 issues → ok', () => {
    const result = parseConsistencyAudit({ issues: [] }, chapter)
    expect(result).not.toBeNull()
    expect(result!.ok).toBe(true)
  })

  it('结构坏 → null', () => {
    expect(parseConsistencyAudit(null, chapter)).toBeNull()
    expect(parseConsistencyAudit({ issues: 'nope' }, chapter)).toBeNull()
  })
})
