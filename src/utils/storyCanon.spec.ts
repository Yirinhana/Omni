import { describe, it, expect } from 'vitest'
import {
  createEmptyCanon, findCanonCharacter, appendLedger, deadSubjects, formatCanonForPrompt,
  type StoryCanon
} from './storyCanon'

function sample(): StoryCanon {
  const c = createEmptyCanon()
  c.pinned.familyTree.protagonist = '洛娅'
  c.pinned.familyTree.mother = { name: '索菲亚·克洛诺斯', note: '计划设计者' }
  c.pinned.characters.push({
    name: '厄瑞斯·断罪', aliases: ['厄瑞斯'],
    sequence: { number: 9, title: '审判之眼', faction: '教会' },
    relationships: [{ who: '洛娅', as: '兄长' }],
    motivation: '追猎洛娅十年', secret: '零九号'
  })
  return c
}

describe('createEmptyCanon', () => {
  it('给出合法空壳', () => {
    const c = createEmptyCanon()
    expect(c.version).toBe(1)
    expect(c.pinned.characters).toEqual([])
    expect(c.ledger).toEqual([])
  })
})

describe('findCanonCharacter', () => {
  it('按正式名命中', () => {
    expect(findCanonCharacter(sample(), '厄瑞斯·断罪')?.sequence?.number).toBe(9)
  })
  it('按别名命中', () => {
    expect(findCanonCharacter(sample(), '厄瑞斯')?.name).toBe('厄瑞斯·断罪')
  })
  it('未命中返回 undefined', () => {
    expect(findCanonCharacter(sample(), '不存在')).toBeUndefined()
  })
})

describe('appendLedger', () => {
  it('不可变追加', () => {
    const c = sample()
    const c2 = appendLedger(c, { chapter: 545, type: 'death', subject: '塞莉娅', fact: '被掳走' })
    expect(c.ledger).toHaveLength(0)
    expect(c2.ledger).toHaveLength(1)
  })
  it('同 subject+type+chapter 去重', () => {
    let c = sample()
    c = appendLedger(c, { chapter: 545, type: 'death', subject: '塞莉娅', fact: 'x' })
    c = appendLedger(c, { chapter: 545, type: 'death', subject: '塞莉娅', fact: 'y' })
    expect(c.ledger).toHaveLength(1)
  })
})

describe('deadSubjects', () => {
  it('列出所有死亡 subject', () => {
    let c = sample()
    c = appendLedger(c, { chapter: 545, type: 'death', subject: '塞莉娅', fact: 'x' })
    c = appendLedger(c, { chapter: 200, type: 'item', subject: '硬币', fact: 'y' })
    expect(deadSubjects(c)).toEqual(['塞莉娅'])
  })
})

describe('formatCanonForPrompt', () => {
  it('含家谱母名、角色序列号、动机', () => {
    const t = formatCanonForPrompt(sample())
    expect(t).toContain('索菲亚·克洛诺斯')
    expect(t).toContain('序列9')
    expect(t).toContain('追猎洛娅十年')
  })
})
