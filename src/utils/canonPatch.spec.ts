import { describe, it, expect } from 'vitest'
import { mergeCanonPatch } from './canonPatch'
import { createEmptyCanon, type StoryCanon } from './storyCanon'

/**
 * A1-1 深化：canon 的"修订"原本是整份重新生成（buildStoryCanonOnce），
 * 继承了初次生成的全部失败模式——v46 就是被"核心层输出被截断（17574 字）"判死的。
 * 定点补丁只重写被拷问点名的条目，输出体积小一个量级，截断风险随之下降。
 *
 * 两条硬规矩：① 补丁没点到的字段原样保留（沿用 rewriteVolume 的语义）；
 * ② 补丁不许删条目——修订把一张角色卡悄悄弄没了，比不修还糟。
 */

function canonWith(): StoryCanon {
  return {
    ...createEmptyCanon(),
    protagonist: '陈炬',
    endingDirection: '旧结局',
    cards: [
      {
        name: '陈炬', aliases: ['炬'], role: 'major', attributes: { 境界: '一阶' },
        background: '废土猎人', motivation: { core: '活下去', root: '妹妹', throughLine: '打', redLine: '不杀无辜', evolution: '可黑化' }
      } as any,
      { name: '秦鹞', aliases: [], role: 'major', attributes: {}, background: '追兵' } as any
    ],
    mysteries: [
      { question: '谁杀了父亲？', answer: '旧答案', revealBy: '第3卷' },
      { question: '兽核从哪来？', answer: '未知', revealBy: '第2卷' }
    ],
    brightLine: [
      { id: 'B1', goal: '旧目标', actions: '旧行动', result: '旧结果', stateDelta: {}, readerEvents: [] } as any,
      { id: 'B2', goal: '目标二', actions: '行动二', result: '结果二', stateDelta: {}, readerEvents: [] } as any
    ],
    darkLine: [
      { id: 'D1', surface: '表层', truth: '真相', intersections: [], mask: { readerSees: '看见', readerBlind: '看不见' } } as any
    ]
  }
}

describe('mergeCanonPatch', () => {
  it('按 name 定位角色卡，只覆盖点到的字段', () => {
    const { canon, applied } = mergeCanonPatch(canonWith(), {
      cards: [{ name: '秦鹞', background: '因执念追杀陈炬的旧同袍' }]
    })
    const qin = canon.cards.find(c => c.name === '秦鹞')!
    expect(qin.background).toBe('因执念追杀陈炬的旧同袍')
    expect(qin.role).toBe('major')          // 没点到的字段原样保留
    expect(canon.cards.find(c => c.name === '陈炬')!.background).toBe('废土猎人')
    expect(applied).toContain('cards:秦鹞')
  })

  it('嵌套对象也是逐字段覆盖，不整块顶掉', () => {
    const { canon } = mergeCanonPatch(canonWith(), {
      cards: [{ name: '陈炬', motivation: { core: '为妹妹复仇' } }]
    })
    const m = canon.cards.find(c => c.name === '陈炬')!.motivation!
    expect(m.core).toBe('为妹妹复仇')
    expect(m.redLine).toBe('不杀无辜')      // 同一对象里没点到的仍在
  })

  it('按 id 覆盖明线段与暗线事件', () => {
    const { canon, applied } = mergeCanonPatch(canonWith(), {
      brightLine: [{ id: 'B1', result: '新结果' }],
      darkLine: [{ id: 'D1', surface: '新表层' }]
    })
    expect(canon.brightLine!.find(b => b.id === 'B1')!.result).toBe('新结果')
    expect(canon.brightLine!.find(b => b.id === 'B1')!.goal).toBe('旧目标')
    expect(canon.darkLine!.find(d => d.id === 'D1')!.surface).toBe('新表层')
    expect(applied).toEqual(expect.arrayContaining(['brightLine:B1', 'darkLine:D1']))
  })

  it('按 question 覆盖谜题', () => {
    const { canon } = mergeCanonPatch(canonWith(), {
      mysteries: [{ question: '谁杀了父亲？', answer: '秦鹞受人指使' }]
    })
    expect(canon.mysteries.find(m => m.question === '谁杀了父亲？')!.answer).toBe('秦鹞受人指使')
    expect(canon.mysteries.find(m => m.question === '兽核从哪来？')!.answer).toBe('未知')
  })

  it('允许新增条目——拷问说"反派人格空白该补张卡"是合法修订', () => {
    const { canon, applied } = mergeCanonPatch(canonWith(), {
      cards: [{ name: '大买家', role: 'major', background: '城的意志拟人化' }]
    })
    expect(canon.cards).toHaveLength(3)
    expect(applied).toContain('cards:大买家(新增)')
  })

  it('补丁不许删条目——给空数组也不删', () => {
    const { canon } = mergeCanonPatch(canonWith(), { cards: [], mysteries: [], brightLine: [] })
    expect(canon.cards).toHaveLength(2)
    expect(canon.mysteries).toHaveLength(2)
    expect(canon.brightLine).toHaveLength(2)
  })

  it('单体字段整体替换', () => {
    const { canon, applied } = mergeCanonPatch(canonWith(), { endingDirection: '新结局走向' })
    expect(canon.endingDirection).toBe('新结局走向')
    expect(applied).toContain('endingDirection')
  })

  it('空补丁 / 非法补丁：canon 原样不动，applied 为空', () => {
    const before = canonWith()
    for (const bad of [null, undefined, 'x', 42, {}, { cards: 'nope' }]) {
      const { canon, applied } = mergeCanonPatch(before, bad)
      expect(applied).toEqual([])
      expect(canon.cards).toHaveLength(2)
      expect(canon.endingDirection).toBe('旧结局')
    }
  })

  it('缺主键的条目被跳过并记账，不静默吞掉', () => {
    const { canon, skipped } = mergeCanonPatch(canonWith(), {
      cards: [{ background: '没有名字' }, { name: '秦鹞', background: '有名字' }]
    })
    expect(skipped).toContain('cards[0]:缺主键')
    expect(canon.cards.find(c => c.name === '秦鹞')!.background).toBe('有名字')
  })

  it('不改原对象（纯函数）', () => {
    const before = canonWith()
    mergeCanonPatch(before, { cards: [{ name: '秦鹞', background: '改了' }] })
    expect(before.cards.find(c => c.name === '秦鹞')!.background).toBe('追兵')
  })
})
