import { describe, it, expect } from 'vitest'
import { isTruncatedJson, assertCanonGrounded } from './canonFromProse'
import { createEmptyCanon } from './storyCanon'
import type { CanonCard } from './storyCanon'

function card(name: string, role: 'major' | 'secondary' = 'major', aliases: string[] = []): CanonCard {
  return {
    name, aliases, role, attributes: {}, relationships: [],
    motivation: { core: '', root: '', throughLine: '', redLine: '', evolution: '' }
  }
}

describe('isTruncatedJson', () => {
  it('完整 JSON 不算截断', () => {
    expect(isTruncatedJson('{"a":1,"cards":[{"name":"莱娜"}]}')).toBe(false)
  })
  it('花括号未闭合算截断', () => {
    expect(isTruncatedJson('{"protagonist":"莱娜","cards":[{"name":"莱娜","gender":"')).toBe(true)
  })
  it('方括号未闭合算截断', () => {
    expect(isTruncatedJson('{"cards":[{"name":"莱娜"}')).toBe(true)
  })
  it('字符串未收尾算截断', () => {
    expect(isTruncatedJson('{"a":"未完的字')).toBe(true)
  })
  it('字符串内的括号不影响判定', () => {
    expect(isTruncatedJson('{"a":"含 { 和 [ 的正文"}')).toBe(false)
  })
})

describe('assertCanonGrounded', () => {
  const prose = '主角莱娜·灰帽，矿工遗孤。反派守夜席首座司灯者。'
  it('主角名与卡名都在散文里则通过', () => {
    const canon = createEmptyCanon()
    canon.protagonist = '莱娜·灰帽'
    canon.cards = [card('莱娜·灰帽')]
    expect(assertCanonGrounded(canon, prose).ok).toBe(true)
  })
  it('主角名不在散文里则不过并报出', () => {
    const canon = createEmptyCanon()
    canon.protagonist = '林渊'
    canon.cards = [card('林渊')]
    const r = assertCanonGrounded(canon, prose)
    expect(r.ok).toBe(false)
    expect(r.issues.join('')).toContain('林渊')
  })
  it('别名命中散文也算接地', () => {
    const canon = createEmptyCanon()
    canon.protagonist = '莱娜·灰帽'
    canon.cards = [card('莱娜·灰帽'), card('司灯者', 'secondary', ['守夜席首座'])]
    expect(assertCanonGrounded(canon, prose).ok).toBe(true)
  })
  it('cards 为空则不过', () => {
    const canon = createEmptyCanon()
    canon.protagonist = '莱娜·灰帽'
    expect(assertCanonGrounded(canon, prose).ok).toBe(false)
  })
})
