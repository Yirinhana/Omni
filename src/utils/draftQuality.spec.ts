import { describe, it, expect } from 'vitest'
import { compareDraftQuality, summarizeVerification, qualityRank, type DraftQuality } from './draftQuality'

/**
 * 审计失败不得按零问题参与选稿（2026-07-28 静态审计 P1 第五条）。
 *
 * 动机/情绪/一致性审计两次失败后返回 degraded，调用方按"零发现"处理，
 * 于是这一稿得 0 分——**满分**。三个审计全挂的稿子会赢过
 * "全部核验通过、只有一处低风险"的稿（1 分）。审计员掉链子反倒成了择优优势。
 *
 * 这和我在番外那边刚修的是同一个病（degraded 记成通过），正文管线这边是原发地。
 *
 * 正确的比法是**字典序**，不是加权和：先比"核验全不全"，再比"问题多不多"。
 * 加权和永远要回答"一次未核验值几分"这种没有正确答案的问题，字典序不用。
 */
const q = (over: Partial<DraftQuality> = {}): DraftQuality =>
  ({ unverifiedDimensions: 0, findingScore: 0, ...over })

describe('compareDraftQuality', () => {
  it('★ 全核验通过但有一处低风险 → 胜过三个审计全挂的稿', () => {
    const verifiedWithMinor = q({ unverifiedDimensions: 0, findingScore: 1 })
    const allAuditsFailed = q({ unverifiedDimensions: 3, findingScore: 0 })
    expect(compareDraftQuality(verifiedWithMinor, allAuditsFailed)).toBeLessThan(0)
  })

  it('核验完整性一样时，才比问题多少', () => {
    expect(compareDraftQuality(q({ findingScore: 2 }), q({ findingScore: 5 }))).toBeLessThan(0)
    expect(compareDraftQuality(q({ findingScore: 5 }), q({ findingScore: 2 }))).toBeGreaterThan(0)
  })

  it('未核验少的一律优先，哪怕它问题更多', () => {
    const verifiedManyIssues = q({ unverifiedDimensions: 0, findingScore: 99 })
    const unverifiedClean = q({ unverifiedDimensions: 1, findingScore: 0 })
    expect(compareDraftQuality(verifiedManyIssues, unverifiedClean)).toBeLessThan(0)
  })

  it('完全相同 → 平手（调用方据此沿用旧稿，不做无谓换稿）', () => {
    expect(compareDraftQuality(q({ findingScore: 3 }), q({ findingScore: 3 }))).toBe(0)
  })

  it('都未核验时按未核验维度数排，再按问题数', () => {
    expect(compareDraftQuality(q({ unverifiedDimensions: 1 }), q({ unverifiedDimensions: 2 }))).toBeLessThan(0)
    expect(compareDraftQuality(
      q({ unverifiedDimensions: 2, findingScore: 1 }),
      q({ unverifiedDimensions: 2, findingScore: 4 })
    )).toBeLessThan(0)
  })
})

describe('summarizeVerification', () => {
  it('三个审计都成功 → 核验通过', () => {
    const r = summarizeVerification({ motivation: 'ok', emotion: 'ok', consistency: 'ok' })
    expect(r.status).toBe('verified')
    expect(r.unverifiedDimensions).toBe(0)
  })

  it('★ 任一审计降级 → 整章标未核验，不许显示通过', () => {
    const r = summarizeVerification({ motivation: 'ok', emotion: 'degraded', consistency: 'ok' })
    expect(r.status).toBe('unverified')
    expect(r.unverifiedDimensions).toBe(1)
    expect(r.note).toContain('情绪')
  })

  it('全挂时把三个维度都点名（公子要看得出到底哪些没验）', () => {
    const r = summarizeVerification({ motivation: 'degraded', emotion: 'degraded', consistency: 'degraded' })
    expect(r.unverifiedDimensions).toBe(3)
    for (const name of ['动机', '情绪', '一致性']) expect(r.note).toContain(name)
  })

  it('未跑（章纲没有节拍表时情绪审计不跑）不算未核验', () => {
    const r = summarizeVerification({ motivation: 'ok', emotion: 'skipped', consistency: 'ok' })
    expect(r.status).toBe('verified')
    expect(r.unverifiedDimensions).toBe(0)
  })
})

describe('qualityRank（压成数值供择优器用）', () => {
  const q = (u: number, f: number): DraftQuality => ({ unverifiedDimensions: u, findingScore: f })

  it('与 compareDraftQuality 顺序一致', () => {
    const pairs: Array<[DraftQuality, DraftQuality]> = [
      [q(0, 1), q(3, 0)],
      [q(0, 99), q(1, 0)],
      [q(1, 2), q(1, 5)],
      [q(1, 0), q(2, 0)]
    ]
    for (const [a, b] of pairs) {
      expect(Math.sign(qualityRank(a) - qualityRank(b))).toBe(Math.sign(compareDraftQuality(a, b)))
    }
  })

  it('★ 问题分再高也压不过一个未核验维度（钳制保证不退化成加权和）', () => {
    expect(qualityRank(q(0, 100000))).toBeLessThan(qualityRank(q(1, 0)))
  })

  it('负数问题分不会把名次做低', () => {
    expect(qualityRank(q(0, -5))).toBe(0)
  })
})

