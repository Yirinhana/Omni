import { describe, it, expect } from 'vitest'
import { correctChapterAgainstCanon } from './canonGuard'
import { createEmptyCanon, emptyMotivation, type StoryCanon } from './storyCanon'

function canon(): StoryCanon {
  const c = createEmptyCanon()
  c.protagonist = '洛娅'
  c.cards.push({
    name: '洛娅', aliases: [], role: 'major', attributes: {},
    relationships: [{ who: '索菲亚', as: '母亲' }, { who: '瓦尔多', as: '父亲' }],
    motivation: emptyMotivation()
  })
  c.cards.push({ name: '赫拉', aliases: [], role: 'secondary', attributes: {}, relationships: [], motivation: emptyMotivation() })
  return c
}

describe('correctChapterAgainstCanon v2', () => {
  it('已知角色被错放到母亲位 → 自动替换回权威母名', () => {
    const r = correctChapterAgainstCanon('她的母亲赫拉站在门口。', canon())
    expect(r.corrected).toBe('她的母亲索菲亚站在门口。')
    expect(r.changes).toHaveLength(1)
  })
  it('已是权威母名 → 不动', () => {
    const r = correctChapterAgainstCanon('她的母亲索菲亚站在门口。', canon())
    expect(r.changes).toHaveLength(0)
  })
  it('母亲后跟常见词（非 canon 名）→ 绝不误替换', () => {
    const r = correctChapterAgainstCanon('她的母亲最后一次回头。父亲三年前走了。', canon())
    expect(r.corrected).toBe('她的母亲最后一次回头。父亲三年前走了。')
    expect(r.changes).toHaveLength(0)
  })
  it('无主角父母 canon → 安全返回原文', () => {
    const r = correctChapterAgainstCanon('随便一句。', createEmptyCanon())
    expect(r.corrected).toBe('随便一句。')
    expect(r.changes).toHaveLength(0)
  })
})
