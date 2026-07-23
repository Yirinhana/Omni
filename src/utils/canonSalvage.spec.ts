import { describe, it, expect } from 'vitest'
import { salvageCanonSections } from './canonSalvage'

describe('salvageCanonSections', () => {
  it('整篇坏但 cards 段好：保留好段，坏段进 dropped', () => {
    const text = '{"protagonist":"沈照","cards":[{"name":"沈照"}],"brightLine":[{"id":"B1"}],"darkLine":[{"id":"D1","mask":{"a":1}],"mask":{"b":2}}'
    const r = salvageCanonSections(text)
    expect(Array.isArray(r.sections.cards)).toBe(true)
    expect(Array.isArray(r.sections.brightLine)).toBe(true)
    // 平衡扫描在语法错误处截断：darkLine 以合法前缀被打捞（丢后续条目但保住管线）
    expect(Array.isArray(r.sections.darkLine)).toBe(true)
    expect((r.sections.darkLine as any[]).length).toBe(1)
  })
  it('cards 段坏：sections 无 cards（调用方判结构不符）', () => {
    const r = salvageCanonSections('{"cards":[{"name":"沈照}],"brightLine":[{"id":"B1"}]}')
    expect(r.sections.cards).toBeUndefined()
  })
  it('对象段（endingPlan/villainPlan）独立打捞', () => {
    const r = salvageCanonSections('{"villainPlan":{"who":"x"},"endingPlan":{"finalState":"y"},"cards":[{"name":"a"}]}')
    expect((r.sections.villainPlan as any).who).toBe('x')
    expect((r.sections.endingPlan as any).finalState).toBe('y')
  })
})
