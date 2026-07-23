import { describe, it, expect } from 'vitest'
import { parseRevealVolume, buildHiddenLineBlock, buildMysteryRevealPlan, findEarlyLeaks } from './hiddenLine'

const canon = {
  version: 2 as const,
  updatedAt: '',
  protagonist: '林砚',
  cards: [],
  roster: [],
  endingDirection: '',
  mysteries: [
    { question: '姐姐去哪了', answer: '林晚主动把自己从城市记忆中删除了', revealBy: '第4卷' },
    { question: '锈钥匙是什么', answer: '回声井底的活体锚', revealBy: '末卷' },
    { question: '乔姨为什么摆两只碗', answer: '她记得有人陪她吃饭', revealBy: '第1卷' }
  ],
  villainPlan: { who: '顾泊川', truePlan: '用遗忘收割维持城市运转', publicCover: '档案修复处的老好人' },
  ledger: []
}

const volumes = [
  { number: 1, title: '锈钥', hiddenBeat: '只埋：钥匙生锈与第二只碗，一个都不揭' },
  { number: 2, title: '站台' }
]

describe('parseRevealVolume', () => {
  it('各形态解析', () => {
    expect(parseRevealVolume('第3卷')).toBe(3)
    expect(parseRevealVolume('卷三末')).toBe(3)
    expect(parseRevealVolume('第四卷')).toBe(4)
    expect(parseRevealVolume('第 5 卷')).toBe(5)
    expect(parseRevealVolume('末卷')).toBe(999)
    expect(parseRevealVolume(undefined)).toBeNull()
    expect(parseRevealVolume('以后再说')).toBeNull()
  })
})

describe('buildHiddenLineBlock', () => {
  it('隔离卷纲暗面，只渲染解锁状态与禁写清单', () => {
    const block = buildHiddenLineBlock(canon, volumes, 0)
    expect(block).not.toContain('本卷暗线任务')
    expect(block).not.toContain('只埋：钥匙生锈与第二只碗')
    expect(block).toContain('【未到期禁写清单')
    expect(block).toContain('姐姐去哪了')
    expect(block).toContain('【已解锁可写的真相】')
    expect(block).toContain('乔姨为什么摆两只碗：她记得有人陪她吃饭')
    expect(block).toContain('反派可见侧')
    expect(block).toContain('档案修复处的老好人')
    expect(block).not.toContain('用遗忘收割维持城市运转')
  })

  it('已到揭示窗口的进可写区', () => {
    const block = buildHiddenLineBlock(canon, volumes, 3)
    expect(block).toContain('【已解锁可写的真相】')
    expect(block).toContain('林晚主动把自己从城市记忆中删除了')
  })

  it('空 canon 时即使卷纲有 hiddenBeat 也不向史官暴露', () => {
    expect(buildHiddenLineBlock(null, volumes, 0)).toBe('')
    expect(buildHiddenLineBlock(null, [], 0)).toBe('')
  })
})

describe('buildMysteryRevealPlan', () => {
  it('规划侧把答案与最早揭示卷绑定成硬约束', () => {
    const text = buildMysteryRevealPlan(canon)
    expect(text).toContain('最早揭示：第4卷')
    expect(text).toContain('既定答案：林晚主动把自己从城市记忆中删除了')
    expect(text).toContain('不得写出答案、结论或同义解释')
  })
})

describe('findEarlyLeaks', () => {
  it('未到期谜底点破即命中', () => {
    const text = '他忽然明白了——原来林晚主动把自己从城市记忆中删除了。'
    expect(findEarlyLeaks(text, canon, 0)).toContain('林晚主动把自己从城市记忆中删除了')
  })

  it('已到窗口不误伤', () => {
    const text = '她记得有人陪她吃饭，所以每天摆两只碗。'
    expect(findEarlyLeaks(text, canon, 0)).toEqual([])
  })

  it('反派暗面也拦', () => {
    const text = '顾泊川用遗忘收割维持城市运转，没人知道。'
    const hits = findEarlyLeaks(text, canon, 0)
    expect(hits.length).toBeGreaterThan(0)
    expect(findEarlyLeaks(text, canon, 0, 1, { includeVillainPlan: false })).toEqual([])
  })

  it('空 canon/空文本安全', () => {
    expect(findEarlyLeaks('', canon, 0)).toEqual([])
    expect(findEarlyLeaks('随便什么', null, 0)).toEqual([])
  })

  it('没有 mysteries 时仍检查反派真计划泄露', () => {
    const onlyVillain = { ...canon, mysteries: [], villainPlan: { who: '顾泊川', truePlan: '用遗忘收割维持城市运转' } }
    expect(findEarlyLeaks('他一直用遗忘收割维持城市运转。', onlyVillain, 0)).toContain('用遗忘收割维持城市运转')
  })
})
