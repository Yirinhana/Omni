import { describe, it, expect } from 'vitest'
import { parseLooseNumber, synthesizeSeedFromText } from './seedSynthesis'

describe('parseLooseNumber', () => {
  it('阿拉伯数字与中文数字', () => {
    expect(parseLooseNumber('350')).toBe(350)
    expect(parseLooseNumber('三百五十')).toBe(350)
    expect(parseLooseNumber('五')).toBe(5)
    expect(parseLooseNumber('两万')).toBe(20000)
    expect(parseLooseNumber('abc')).toBeUndefined()
  })
})

describe('synthesizeSeedFromText', () => {
  it('标准"标签：值"格式', () => {
    const d = synthesizeSeedFromText('种子句：少年捡到会说话的剑\n题材：东方玄幻\n目标：三百五十章\n风格：番茄爆款')
    expect(d?.seedSentence).toBe('少年捡到会说话的剑')
    expect(d?.genre).toBe('东方玄幻')
    expect(d?.targetChapters).toBe(350)
    expect(d?.marketStyle).toBe('tomato')
  })

  it('真人口语格式：一句话故事是"…"，题材X，N 章，每章 M 字，番茄风', () => {
    const d = synthesizeSeedFromText('我要开一本新书：一句话故事是"深夜便利店的店员林照发现每位顾客头顶都浮着死亡日期"，题材悬疑灵异，5 章，每章 2200 字，番茄风')
    expect(d?.seedSentence).toContain('深夜便利店')
    expect(d?.genre).toBe('悬疑灵异')
    expect(d?.targetChapters).toBe(5)
    expect(d?.targetWordsPerChapter).toBe(2200)
    expect(d?.marketStyle).toBe('tomato')
  })

  it('兜底提取保留用户明确的卷规模', () => {
    const d = synthesizeSeedFromText('种子句：雨会记住名字\n题材：都市悬疑\n全书严格三卷十五章，每卷五章，每章一千八百字，番茄风')
    expect(d?.targetChapters).toBe(15)
    expect(d?.targetWordsPerChapter).toBe(1800)
    expect(d?.targetVolumes).toBe(3)
    expect(d?.volumeChapterTargets).toEqual([5, 5, 5])
  })

  it('三要素缺一 → null（不误代调）', () => {
    expect(synthesizeSeedFromText('题材：玄幻，三百章')).toBeNull() // 缺种子句
    expect(synthesizeSeedFromText('种子句：少年捡到剑，题材：玄幻')).toBeNull() // 缺章数
    expect(synthesizeSeedFromText('随便聊聊今天天气')).toBeNull()
  })
})
