import { describe, it, expect } from 'vitest'
import { mergeAuditFindings, buildMergedDirective, type AuditFinding } from './mergedRework'

/**
 * 公子点破的关键：**并行审计如果还是各修各的，只省了等待时间，改稿次数没变。**
 * 原来的链路是 校雠审→改 → 动机审→改 → 情绪审→改，史官被叫起来最多三次，
 * 而且每改一次前两次的结论就作废（正文变了）——改 A 破 B 是必然的。
 *
 * 合并返工：三个审计并发跑同一稿 → 发现合并成一份 → **史官只改一次** →
 * 再并发复核一次。这才是并行的意义所在。
 */

const f = (dim: AuditFinding['dimension'], problem: string, severity: AuditFinding['severity'] = 'high'): AuditFinding =>
  ({ dimension: dim, severity, problem, evidence: '' })

describe('mergeAuditFindings', () => {
  it('三个维度的发现合成一份，按严重度排序', () => {
    const merged = mergeAuditFindings([
      f('emotion', '第3拍未兑现', 'medium'),
      f('consistency', '通讯器状态矛盾', 'high'),
      f('motivation', '老莫动机断裂', 'high')
    ])
    expect(merged).toHaveLength(3)
    expect(merged[0].severity).toBe('high')
    expect(merged[merged.length - 1].severity).toBe('medium')
  })

  it('空输入返回空', () => {
    expect(mergeAuditFindings([])).toEqual([])
  })

  it('去重：同一维度同一问题只留一条', () => {
    const merged = mergeAuditFindings([
      f('consistency', '通讯器状态矛盾'),
      f('consistency', '通讯器状态矛盾')
    ])
    expect(merged).toHaveLength(1)
  })

  it('不同维度的同名问题不去重（是两个视角各自看到的）', () => {
    const merged = mergeAuditFindings([
      f('consistency', '老莫前后不一'),
      f('motivation', '老莫前后不一')
    ])
    expect(merged).toHaveLength(2)
  })

  it('条数有上限——一次塞三十条史官改不动', () => {
    const many = Array.from({ length: 40 }, (_, i) => f('consistency', `问题${i}`))
    expect(mergeAuditFindings(many).length).toBeLessThanOrEqual(12)
  })

  it('超限时优先保高危', () => {
    const mixed = [
      ...Array.from({ length: 20 }, (_, i) => f('emotion', `低${i}`, 'low')),
      f('consistency', '致命矛盾', 'high')
    ]
    const merged = mergeAuditFindings(mixed)
    expect(merged.some(x => x.problem === '致命矛盾')).toBe(true)
  })
})

describe('buildMergedDirective', () => {
  const findings = [
    f('consistency', '通讯器先说关掉塞口袋，后文又掏出查看'),
    f('motivation', '老莫动机与行动断裂'),
    f('emotion', '第3拍"震惊"未兑现', 'medium')
  ]

  it('一份指令里三个维度都点到', () => {
    const d = buildMergedDirective(findings)
    expect(d).toContain('通讯器')
    expect(d).toContain('老莫')
    expect(d).toContain('第3拍')
  })

  it('标出维度，让史官知道each条是哪一类问题', () => {
    const d = buildMergedDirective(findings)
    expect(d).toMatch(/事实|一致/)
    expect(d).toMatch(/动机/)
    expect(d).toMatch(/情绪/)
  })

  it('必须声明一次改完——不许只挑一条改', () => {
    const d = buildMergedDirective(findings)
    expect(d).toMatch(/一并|全部|逐条/)
  })

  it('必须保留剧情与章尾钩子（返工不是重写）', () => {
    const d = buildMergedDirective(findings)
    expect(d).toMatch(/钩子|保留|不许改/)
  })

  it('空发现返回空串（没问题就别叫史官）', () => {
    expect(buildMergedDirective([])).toBe('')
  })
})
