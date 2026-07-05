import { describe, it, expect } from 'vitest'
import { checkRelationConsistency } from './canonRelations'
import { createEmptyCanon, emptyMotivation, type StoryCanon, type CanonCard } from './storyCanon'

function card(name: string, gender: string | undefined, rels: Array<{ who: string; as: string }>): CanonCard {
  return { name, aliases: [], role: 'secondary', gender, attributes: {}, relationships: rels, motivation: emptyMotivation() }
}
function canonWith(cards: CanonCard[]): StoryCanon {
  const c = createEmptyCanon(); c.cards = cards; return c
}

describe('checkRelationConsistency', () => {
  it('同一人被安到互斥性别角色（诺拉爹妈不分）→ 冲突', () => {
    const c = canonWith([
      card('洛娅', '女', [{ who: '诺拉', as: '母亲' }]),
      card('厄瑞斯', '男', [{ who: '诺拉', as: '父亲' }])
    ])
    const conflicts = checkRelationConsistency(c)
    expect(conflicts.length).toBeGreaterThan(0)
    expect(conflicts[0].subject).toBe('诺拉')
  })
  it('角色性别与指向它的关系角色矛盾 → 冲突', () => {
    const c = canonWith([
      card('索菲亚', '女', []),
      card('洛娅', '女', [{ who: '索菲亚', as: '父亲' }])   // 索菲亚是女却被叫父亲
    ])
    const conflicts = checkRelationConsistency(c)
    expect(conflicts.some(x => x.subject === '索菲亚')).toBe(true)
  })
  it('一致的关系 → 无冲突', () => {
    const c = canonWith([
      card('洛娅', '女', [{ who: '索菲亚', as: '母亲' }, { who: '厄瑞斯', as: '兄长' }]),
      card('索菲亚', '女', []),
      card('厄瑞斯', '男', [])
    ])
    expect(checkRelationConsistency(c)).toHaveLength(0)
  })
})
