import { describe, it, expect } from 'vitest'
import { canonToRosterText } from './canonRoster'
import { createEmptyCanon } from './storyCanon'
import type { CanonCard } from './storyCanon'

function card(name: string, opts: Partial<CanonCard> = {}): CanonCard {
  return {
    name, aliases: [], role: 'secondary', attributes: {}, relationships: [],
    motivation: { core: '', root: '', throughLine: '', redLine: '', evolution: '' },
    ...opts
  }
}

describe('canonToRosterText', () => {
  it('空 canon 提示无人物', () => {
    expect(canonToRosterText(createEmptyCanon())).toContain('还没有人物')
  })
  it('列出角色的名/身份/动机/与主角关系', () => {
    const canon = createEmptyCanon()
    canon.protagonist = '莱娜'
    canon.cards = [
      card('莱娜', { role: 'major', gender: '女', attributes: { 身份: '矿奴' }, motivation: { core: '越狱求生', root: '', throughLine: '', redLine: '', evolution: '' } }),
      card('司灯者', { role: 'major', motivation: { core: '守护秘密', root: '', throughLine: '', redLine: '', evolution: '' }, relationships: [{ who: '莱娜', as: '对立' }] })
    ]
    const txt = canonToRosterText(canon)
    expect(txt).toContain('莱娜')
    expect(txt).toContain('主角')
    expect(txt).toContain('越狱求生')
    expect(txt).toContain('司灯者')
    expect(txt).toContain('对立')   // 与主角关系
  })
})
