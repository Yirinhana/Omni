import { describe, it, expect } from 'vitest'
import {
  createEmptyCanon, findCard, upsertRoster, shouldPromote, appendLedger,
  deadCharacters, formatCardsForPrompt, formatStatusForPrompt, emptyMotivation,
  stripBibleCharacterSection,
  type StoryCanon, type StoryStatus
} from './storyCanon'

function sample(): StoryCanon {
  const c = createEmptyCanon()
  c.cards.push({
    name: '厄瑞斯·断罪', aliases: ['厄瑞斯'], role: 'major',
    attributes: { 序列: '9', 阵营: '教会' },
    personality: '冷', speechStyle: '短句',
    relationships: [{ who: '洛娅', as: '兄长' }],
    motivation: { ...emptyMotivation(), core: '追猎洛娅', redLine: '不伤女儿' },
    secret: '零九号'
  })
  return c
}

describe('createEmptyCanon', () => {
  it('v2 空壳', () => {
    const c = createEmptyCanon()
    expect(c.version).toBe(2)
    expect(c.cards).toEqual([])
    expect(c.roster).toEqual([])
  })
})

describe('findCard', () => {
  it('按名/别名命中', () => {
    expect(findCard(sample(), '厄瑞斯·断罪')?.attributes.序列).toBe('9')
    expect(findCard(sample(), '厄瑞斯')?.name).toBe('厄瑞斯·断罪')
    expect(findCard(sample(), '无此人')).toBeUndefined()
  })
})

describe('upsertRoster + shouldPromote', () => {
  it('新增再累加登场，达阈值可提级', () => {
    let c = createEmptyCanon()
    c = upsertRoster(c, '路人甲', 10, '铁匠')
    c = upsertRoster(c, '路人甲', 12)
    c = upsertRoster(c, '路人甲', 15)
    const e = c.roster.find(r => r.name === '路人甲')!
    expect(e.appearances).toBe(3)
    expect(e.hasCard).toBe(false)
    expect(shouldPromote(e, 3)).toBe(true)
    expect(shouldPromote(e, 5)).toBe(false)
  })
  it('已有卡的角色 hasCard=true 不提级', () => {
    let c = sample()
    c = upsertRoster(c, '厄瑞斯·断罪', 5)
    const e = c.roster.find(r => r.name === '厄瑞斯·断罪')!
    expect(e.hasCard).toBe(true)
    expect(shouldPromote(e, 1)).toBe(false)
  })
})

describe('appendLedger（只非人物）', () => {
  it('追加+去重', () => {
    let c = createEmptyCanon()
    c = appendLedger(c, { chapter: 3, type: 'item', subject: '硬币', fact: '交给洛娅' })
    c = appendLedger(c, { chapter: 3, type: 'item', subject: '硬币', fact: 'x' })
    expect(c.ledger).toHaveLength(1)
  })
})

describe('deadCharacters', () => {
  it('从状态表列已死', () => {
    const st: StoryStatus = {
      洛娅: { location: '', aliveState: '活', situation: '', knows: '', relationToProtagonist: '', sinceChapter: 1 },
      塞莉娅: { location: '', aliveState: '死', situation: '', knows: '', relationToProtagonist: '', sinceChapter: 545 }
    }
    expect(deadCharacters(st)).toEqual(['塞莉娅'])
  })
})

describe('formatCardsForPrompt', () => {
  it('含属性/动机；relevant 过滤', () => {
    const t = formatCardsForPrompt(sample())
    expect(t).toContain('序列:9')
    expect(t).toContain('追猎洛娅')
    expect(formatCardsForPrompt(sample(), ['不相关'])).not.toContain('厄瑞斯')
    expect(formatCardsForPrompt(sample(), ['厄瑞斯'])).toContain('厄瑞斯')
  })
  it('includeVillainPlan:false 时不输出反派真实计划（写正文视角限知），默认仍带', () => {
    const c = sample()
    c.villainPlan = { who: '厄瑞斯·断罪', truePlan: '献祭全城开神门' }
    expect(formatCardsForPrompt(c)).toContain('献祭全城开神门')
    const t = formatCardsForPrompt(c, undefined, { includeVillainPlan: false })
    expect(t).not.toContain('反派真实计划')
    expect(t).not.toContain('献祭全城开神门')
    expect(t).toContain('厄瑞斯')  // 角色卡本身照常注入
  })
})

describe('stripBibleCharacterSection', () => {
  it('剥掉人物卡段，保留前后段', () => {
    const bible = '【世界规则】\n· 规则A：内容\n\n【人物卡】\n· 张三：性格\n· 李四：动机\n\n【派系势力】\n· 华山：立场'
    const t = stripBibleCharacterSection(bible)
    expect(t).toContain('世界规则')
    expect(t).toContain('派系势力')
    expect(t).not.toContain('人物卡')
    expect(t).not.toContain('张三')
  })
  it('人物卡在末尾也能剥', () => {
    const t = stripBibleCharacterSection('【世界规则】\n· A\n\n【人物卡】\n· 张三：x')
    expect(t).not.toContain('张三')
    expect(t).toContain('世界规则')
  })
  it('无人物卡段原样返回', () => {
    expect(stripBibleCharacterSection('【世界规则】\n· A')).toBe('【世界规则】\n· A')
  })
})

describe('formatStatusForPrompt', () => {
  it('列出存亡+位置', () => {
    const st: StoryStatus = { 塞莉娅: { location: '牢房', aliveState: '死', situation: '', knows: '', relationToProtagonist: '', sinceChapter: 545 } }
    const t = formatStatusForPrompt(st)
    expect(t).toContain('塞莉娅：死')
    expect(t).toContain('@牢房')
  })
})
