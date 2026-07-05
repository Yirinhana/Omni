import { describe, it, expect } from 'vitest'
import { correctChapterAgainstCanon } from './canonGuard'
import { createEmptyCanon, type StoryCanon } from './storyCanon'

function canon(): StoryCanon {
  const c = createEmptyCanon()
  c.pinned.familyTree.protagonist = '洛娅'
  c.pinned.familyTree.mother = { name: '索菲亚' }
  c.pinned.characters.push({
    name: '厄瑞斯', aliases: [], sequence: { number: 9, title: '审判之眼', faction: '教会' },
    relationships: [], motivation: 'x'
  })
  return c
}

describe('correctChapterAgainstCanon', () => {
  it('关系语境错名 → 替换为 canon 母名', () => {
    const r = correctChapterAgainstCanon('她的母亲赫拉站在门口。', canon())
    expect(r.corrected).toBe('她的母亲索菲亚站在门口。')
    expect(r.changes).toHaveLength(1)
  })
  it('已是 canon 母名 → 不改', () => {
    const r = correctChapterAgainstCanon('她的母亲索菲亚站在门口。', canon())
    expect(r.corrected).toBe('她的母亲索菲亚站在门口。')
    expect(r.changes).toHaveLength(0)
  })
  it('角色配错序列号 → 替换回 canon 号', () => {
    const r = correctChapterAgainstCanon('厄瑞斯，序列13，抬起手。', canon())
    expect(r.corrected).toContain('厄瑞斯，序列9')
    expect(r.changes).toHaveLength(1)
  })
  it('角色配对的序列号 → 不改', () => {
    const r = correctChapterAgainstCanon('厄瑞斯，序列9，抬起手。', canon())
    expect(r.changes).toHaveLength(0)
  })
  it('无 canon 母亲/角色时安全返回原文', () => {
    const r = correctChapterAgainstCanon('随便一句话。', createEmptyCanon())
    expect(r.corrected).toBe('随便一句话。')
    expect(r.changes).toHaveLength(0)
  })
})
