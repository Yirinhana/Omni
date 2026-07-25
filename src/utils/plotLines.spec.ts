import { describe, it, expect } from 'vitest'
import { checkPlotLines, publicIntersectionNote, safeForeshadowPlansForWriting } from './plotLines'
import { formatForeshadowsForPrompt, syncForeshadowPlan } from './foreshadow'
import { createEmptyCanon, type StoryCanon, type BrightSegment, type DarkEvent } from './storyCanon'

// 造一份全合规的 canon：默认值即过全部校验，按用例覆盖差异字段
function seg(id: string, patch: Partial<BrightSegment> = {}): BrightSegment {
  return {
    id, goal: `目标${id}`, actions: `行动${id}`, result: `结果${id}`,
    stateDelta: { 地位: `变化${id}` }, readerEvents: [`事件${id}`],
    ...patch
  }
}

function ev(id: string, patch: Partial<DarkEvent> = {}): DarkEvent {
  return {
    id, surface: `表面${id}`, truth: `真相${id}`,
    intersections: [{ withSegment: 'B1', form: '暗示', note: '借一句闲谈露头' }],
    mask: { readerSees: `可见${id}`, readerBlind: `不可见${id}` },
    servesCondition: '集齐三件信物',
    ...patch
  }
}

function canon(patch: Partial<StoryCanon> = {}): StoryCanon {
  const c = createEmptyCanon()
  c.endingPlan = { finalState: '终局', cost: '代价', conditionList: ['集齐三件信物'] }
  c.brightLine = [seg('B1'), seg('B2')]
  c.darkLine = [ev('D1')]
  c.mysteries = [{ question: '第二双脚印是谁留下的？', answer: '失踪的守门人' }]
  c.foreshadowPlan = [{ content: '门槛外总有一深一浅两枚泥印', plantAt: 'B1', payoffAt: 'B2', servesMystery: '第二双脚印是谁留下的？' }]
  return { ...c, ...patch }
}

describe('checkPlotLines', () => {
  it('全合规的 canon 返回空违规列表', () => {
    expect(checkPlotLines(canon())).toEqual([])
  })

  it('旧 canon（无 brightLine/darkLine 字段）跳过校验，向后兼容', () => {
    const c = canon({ brightLine: undefined, darkLine: undefined, foreshadowPlan: undefined })
    expect(checkPlotLines(c)).toEqual([])
  })

  it('明线书为空数组判违规', () => {
    const v = checkPlotLines(canon({ brightLine: [], darkLine: undefined, foreshadowPlan: undefined }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('明线书为空')
  })

  it('明线段四维全空判真空段', () => {
    const v = checkPlotLines(canon({ brightLine: [seg('B1', { stateDelta: {} }), seg('B2')] }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('B1')
    expect(v[0]).toContain('真空段')
  })

  it('相邻段 result 与下段 goal 逐字相同判违规（含仅差空白）', () => {
    const v = checkPlotLines(canon({
      brightLine: [seg('B1', { result: '站稳脚跟' }), seg('B2', { goal: '站稳 脚跟' })]
    }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('B2')
    expect(v[0]).toContain('逐字相同')
  })

  it('暗线事件没有交汇点判违规', () => {
    const v = checkPlotLines(canon({ darkLine: [ev('D1', { intersections: [] })] }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('D1')
    expect(v[0]).toContain('没有交汇点')
  })

  it('交汇点 withSegment 匹配不到明线段 id 判违规', () => {
    const v = checkPlotLines(canon({
      darkLine: [ev('D1', { intersections: [{ withSegment: 'B9', form: '暗示', note: '露头' }] })]
    }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('B9')
    expect(v[0]).toContain('匹配不到')
  })

  it('遮罩 readerSees 或 readerBlind 为空判违规', () => {
    const v = checkPlotLines(canon({ darkLine: [ev('D1', { mask: { readerSees: '  ', readerBlind: '不可见' } })] }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('遮罩不完整')
  })

  it('readerSees 与 readerBlind 内容相同判"可见即全泄"', () => {
    const v = checkPlotLines(canon({ darkLine: [ev('D1', { mask: { readerSees: '同一句话', readerBlind: '同一句话' } })] }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('可见即全泄')
  })

  it('truth 与 readerSees 逐字相同判违规（读者可见层≠真相层）', () => {
    const v = checkPlotLines(canon({
      darkLine: [ev('D1', { truth: '他是卧底', mask: { readerSees: '他是卧底', readerBlind: '动机未明' } })]
    }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('真相层')
  })

  it('终局条件无暗线事件服务判闭环断裂（servesCondition 空白归一后仍匹配不上）', () => {
    const v = checkPlotLines(canon({ darkLine: [ev('D1', { servesCondition: '别的条件' })] }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('集齐三件信物')
    expect(v[0]).toContain('闭环断裂')
  })

  it('servesCondition 与条件仅差空白算覆盖（空白归一）', () => {
    const v = checkPlotLines(canon({ darkLine: [ev('D1', { servesCondition: '集齐 三件 信物' })] }))
    expect(v).toEqual([])
  })

  it('伏笔埋设段必须严格早于兑现段，末卷视为明线段之后', () => {
    expect(checkPlotLines(canon({
      foreshadowPlan: [{ content: '旧锁上的新划痕', plantAt: 'B2', payoffAt: 'B2', servesMystery: '第二双脚印是谁留下的？' }]
    }))).toEqual([expect.stringContaining('时序倒置')])
    expect(checkPlotLines(canon({
      foreshadowPlan: [{ content: '旧锁上的新划痕', plantAt: 'B2', payoffAt: '末卷', servesMystery: '第二双脚印是谁留下的？' }]
    }))).toEqual([])
  })

  it('伏笔弧段引用不存在时逐项报错', () => {
    const violations = checkPlotLines(canon({
      foreshadowPlan: [{ content: '旧锁上的新划痕', plantAt: 'B0', payoffAt: 'B9', servesMystery: '第二双脚印是谁留下的？' }]
    }))
    expect(violations.some(item => item.includes('plantAt="B0"'))).toBe(true)
    expect(violations.some(item => item.includes('payoffAt="B9"'))).toBe(true)
  })

  it('每条谜题至少一条伏笔服务，且 servesMystery 必须匹配 question 原文', () => {
    const missing = checkPlotLines(canon({ foreshadowPlan: [] }))
    expect(missing).toEqual([expect.stringContaining('没有伏笔计划服务')])

    const unknown = checkPlotLines(canon({
      foreshadowPlan: [{ content: '旧锁上的新划痕', plantAt: 'B1', payoffAt: 'B2', servesMystery: '不存在的谜题' }]
    }))
    expect(unknown.some(item => item.includes('匹配不到 mysteries'))).toBe(true)
    expect(unknown.some(item => item.includes('没有伏笔计划服务'))).toBe(true)
  })

  it('伏笔计划直接携带谜底或 readerBlind 时拦截，且不会进入史官提示', () => {
    const leakedAnswer = canon({
      foreshadowPlan: [{ content: '失踪的守门人会在终局现身', plantAt: 'B1', payoffAt: 'B2', servesMystery: '第二双脚印是谁留下的？' }]
    })
    const leakedBlind = canon({
      darkLine: [ev('D1', { mask: { readerSees: '门外只有泥印', readerBlind: '泥印来自密道守门人' } })],
      foreshadowPlan: [{ content: '泥印来自密道守门人', plantAt: 'B1', payoffAt: 'B2', servesMystery: '第二双脚印是谁留下的？' }]
    })

    expect(checkPlotLines(leakedAnswer).some(item => item.includes('mystery.answer'))).toBe(true)
    expect(checkPlotLines(leakedBlind).some(item => item.includes('mask.readerBlind'))).toBe(true)
    expect(safeForeshadowPlansForWriting(leakedAnswer)).toEqual([])
    expect(safeForeshadowPlansForWriting(leakedBlind)).toEqual([])

    const prompt = formatForeshadowsForPrompt(
      syncForeshadowPlan([], safeForeshadowPlansForWriting(leakedBlind)),
      1,
      { currentSegments: ['B1'], segmentOrder: ['B1', 'B2'] }
    )
    expect(prompt).toBe('')
    expect(prompt).not.toContain('泥印来自密道守门人')
  })

  it('伏笔计划携带隐藏知识的长句片段或反派真实计划时也拦截', () => {
    const leaked = canon({
      villainPlan: { who: '顾泊川', truePlan: '用遗忘收割维持城市运转，再销毁旧档案' },
      darkLine: [ev('D1', { truth: '他在祭奠青娘，因为她是地下密道的守门人' })],
      foreshadowPlan: [
        { content: '他在祭奠青娘', plantAt: 'B1', payoffAt: 'B2', servesMystery: '第二双脚印是谁留下的？' },
        { content: '用遗忘收割维持城市运转', plantAt: 'B1', payoffAt: 'B2', servesMystery: '第二双脚印是谁留下的？' }
      ]
    })
    expect(safeForeshadowPlansForWriting(leaked)).toEqual([])
  })

  it('极短隐藏值与伏笔内容完全相同时也拦截', () => {
    const leaked = canon({
      darkLine: [ev('D1', { truth: '内鬼' })],
      foreshadowPlan: [{ content: '内鬼', plantAt: 'B1', payoffAt: 'B2', servesMystery: '第二双脚印是谁留下的？' }]
    })
    expect(checkPlotLines(leaked).some(item => item.includes('D1 truth'))).toBe(true)
    expect(safeForeshadowPlansForWriting(leaked)).toEqual([])
  })

  it('只含读者可见线索的伏笔计划可以进入写作侧', () => {
    const safe = canon()
    const plans = safeForeshadowPlansForWriting(safe)
    expect(plans).toEqual(safe.foreshadowPlan)

    const prompt = formatForeshadowsForPrompt(
      syncForeshadowPlan([], plans),
      1,
      { currentSegments: ['B1'], segmentOrder: ['B1', 'B2'] }
    )
    expect(prompt).toContain('门槛外总有一深一浅两枚泥印')
    expect(prompt).not.toContain('失踪的守门人')
  })
})

// ─── 期 2：章级切片与遮罩泄露闸 ───
import { segmentsForChapter, buildDarkSlice, darkIntersectionsForChapter, findMaskLeaks } from './plotLines'

const canon2 = {
  protagonist: '甲', cards: [], roster: [], mysteries: [], ledger: [], version: 1, updatedAt: '',
  brightLine: [
    { id: 'B1', goal: '入局', actions: '查案', result: '发现真相一角', stateDelta: { 真相: '知道布偶会活' }, readerEvents: ['雨夜敲门'] },
    { id: 'B2', goal: '追凶', actions: '对质', result: '揪出内鬼', stateDelta: { 关系: '与婆婆决裂' }, readerEvents: ['祠堂对质'] }
  ],
  darkLine: [
    { id: 'D1', surface: '婆婆夜里烧纸', truth: '她在祭奠青娘', intersections: [{ withSegment: 'B1', form: '暗示', note: '纸灰里有布偶碎片' }], mask: { readerSees: '婆婆在烧旧衣服', readerBlind: '烧的是青娘的嫁衣残片' }, revealBy: '第2卷' },
    { id: 'D2', surface: '主角捡到银针', truth: '银针是封印钥匙', intersections: [{ withSegment: 'B2', form: '直接碰撞', note: '针认主发烫' }], mask: { readerSees: '一根普通银针', readerBlind: '针上刻着封印咒文' } }
  ]
} as unknown as StoryCanon
const vols2 = [{ number: 1, segments: ['B1', 'B2'] }] as any

describe('segmentsForChapter', () => {
  it('按章序比例切段', () => {
    expect(segmentsForChapter(canon2, vols2, 0, 0, 4)).toEqual(['B1'])
    expect(segmentsForChapter(canon2, vols2, 0, 1, 4)).toEqual(['B1'])
    expect(segmentsForChapter(canon2, vols2, 0, 2, 4)).toEqual(['B2'])
    expect(segmentsForChapter(canon2, vols2, 0, 3, 4)).toEqual(['B2'])
  })
  it('卷无 segments 或无明线 → 空', () => {
    expect(segmentsForChapter(canon2, [{ number: 1, segments: [] }] as any, 0, 0, 4)).toEqual([])
    expect(segmentsForChapter({ ...canon2, brightLine: undefined } as any, vols2, 0, 0, 4)).toEqual([])
  })
})

describe('buildDarkSlice', () => {
  it('前半卷章拿到 D1 切片，含表面与可见侧，不含真相与不可见侧', () => {
    const s = buildDarkSlice(canon2, vols2, 0, 0, 4)
    expect(s).toContain('婆婆夜里烧纸')
    expect(s).toContain('暗示')
    expect(s).toContain('婆婆在烧旧衣服')
    expect(s).not.toContain('祭奠青娘')
    expect(s).not.toContain('嫁衣残片')
  })
  it('后半卷 D2 只分给一个章节；无命中段返回空', () => {
    expect(buildDarkSlice(canon2, vols2, 0, 2, 4)).toContain('主角捡到银针')
    expect(buildDarkSlice(canon2, vols2, 0, 3, 4)).toBe('')
    expect(buildDarkSlice(canon2, [{ number: 1, segments: [] }] as any, 0, 0, 4)).toBe('')
  })

  it('公开字段若错误复制隐藏知识，写作侧用通用描述替换', () => {
    const polluted = {
      ...canon2,
      darkLine: [{
        ...canon2.darkLine![0],
        surface: '她在祭奠青娘',
        intersections: [{ withSegment: 'B1', form: '暗示', note: '烧的是青娘的嫁衣残片' }],
        mask: { readerSees: '烧的是青娘的嫁衣残片', readerBlind: '烧的是青娘的嫁衣残片' }
      }]
    } as StoryCanon
    const slice = buildDarkSlice(polluted, vols2, 0, 0, 4)
    expect(slice).toContain('可观察的反常现象')
    expect(slice).not.toContain('祭奠青娘')
    expect(slice).not.toContain('嫁衣残片')
  })
})

describe('publicIntersectionNote', () => {
  it('只保留读者可观察动作，切掉破折号后的作者解释', () => {
    expect(publicIntersectionNote('左眼在暗处微微发光——这是灯芯燃烧的特征')).toBe('左眼在暗处微微发光')
    expect(publicIntersectionNote('总问她在找什么，实际是通过电脑向上汇报')).toBe('总问她在找什么')
  })
})

describe('darkIntersectionsForChapter', () => {
  it('同一段跨多章时每个交汇点只分配一次，不向每章重复整卷任务', () => {
    const oneSegment = [{ number: 1, segments: ['B1'] }] as any
    const many = {
      ...canon2,
      darkLine: Array.from({ length: 4 }, (_, index) => ({
        id: `D${index + 1}`,
        surface: `表面${index + 1}`,
        truth: `真相${index + 1}`,
        intersections: [{ withSegment: 'B1', form: '暗示', note: `动作${index + 1}` }],
        mask: { readerSees: `可见${index + 1}`, readerBlind: `不可见${index + 1}` }
      }))
    } as unknown as StoryCanon
    const perChapter = Array.from({ length: 5 }, (_, chapter) => darkIntersectionsForChapter(many, oneSegment, 0, chapter, 5))
    expect(perChapter.map(items => items.length)).toEqual([1, 1, 1, 1, 0])
    expect(perChapter.flat().map(item => item.note)).toEqual(['动作1', '动作2', '动作3', '动作4'])
    expect(JSON.stringify(perChapter)).not.toContain('真相')
    expect(JSON.stringify(perChapter)).not.toContain('不可见')
  })
})

describe('findMaskLeaks', () => {
  it('正文出现本章暗线的不可见侧片段即命中；不在本章段不命中', () => {
    expect(findMaskLeaks('他看到那堆烧的是青娘的嫁衣残片，愣住了', canon2, vols2, 0, 0, 4)).toEqual(['烧的是青娘的嫁衣残片'])
    expect(findMaskLeaks('针上刻着封印咒文', canon2, vols2, 0, 0, 4)).toEqual([])
    expect(findMaskLeaks('针上刻着封印咒文', canon2, vols2, 0, 3, 4)).toEqual(['针上刻着封印咒文'])
  })
  it('无关正文返回空', () => {
    expect(findMaskLeaks('今天天气不错', canon2, vols2, 0, 0, 4)).toEqual([])
  })
})

// ─── SK-FORGE v4.0 采纳：故事发动机 + 人物发动机八问校验 ───
import { checkStoryEngine, checkCharacterEngines } from './plotLines'
import { emptyMotivation, type CanonCard, type CanonCardEngine, type StoryEngine } from './storyCanon'

function stressRound(round: number, difference: string) {
  return { round, newGoal: `第${round}轮目标`, newObstacle: `第${round}轮阻力`, difference, stateChange: `第${round}轮状态变化` }
}

// 10 轮互不相似的"本质差异"（措辞模板化会被弱相似度启发式误伤，见 plotLines.highlySimilar 注释）
const DISTINCT_DIFFERENCES = [
  '从个人复仇升级为保住整个宗族',
  '赌注从钱财变成妹妹的性命',
  '对手从管家换成幕后宗主',
  '主角首次知晓身世真相的一角',
  '盟友倒戈，关系网彻底重组',
  '能力代价反噬，左眼失明',
  '从防守转为潜入敌营偷账册',
  '发现父亲之死与宗主有关',
  '被迫与昔日仇家联手',
  '真相颠覆：恩人即元凶'
]

function engine(patch: Partial<StoryEngine> = {}): StoryEngine {
  return {
    cycle: '主角主动行动→阶段成果→局面改变→新代价→更高目标',
    fuels: ['成长', '谜团'],
    stressTest: DISTINCT_DIFFERENCES.map((difference, i) => stressRound(i + 1, difference)),
    ...patch
  }
}

function cardWithEngine(name: string, role: 'major' | 'secondary', eng?: CanonCardEngine): CanonCard {
  return {
    name, aliases: [], role, attributes: {}, relationships: [],
    motivation: emptyMotivation(), engine: eng
  }
}

const fullEngine = (): CanonCardEngine => ({
  currentWant: '夺回被查封的祖产', whyNow: '下月拍卖', fearLosing: '妹妹的信任',
  means: '借钱与谈判', neverDo: '伤害家人', misjudgment: '以为仇家只有一人',
  withoutProtagonist: '独自筹款并调查幕后买家', whoSuffers: '现任业主'
})

describe('checkStoryEngine', () => {
  it('合规发动机返回空违规列表', () => {
    expect(checkStoryEngine(canon({ storyEngine: engine() }))).toEqual([])
  })

  it('storyEngine 缺失判违规', () => {
    const v = checkStoryEngine(canon())
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('故事发动机缺失')
  })

  it('cycle 为空、fuels 不足两类分别判违规', () => {
    expect(checkStoryEngine(canon({ storyEngine: engine({ cycle: '  ' }) })))
      .toEqual([expect.stringContaining('cycle 为空')])
    const v = checkStoryEngine(canon({ storyEngine: engine({ fuels: ['成长'] }) }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('燃料不足')
  })

  it('压力测试不足 10 轮判违规', () => {
    const v = checkStoryEngine(canon({ storyEngine: engine({ stressTest: engine().stressTest.slice(0, 9) }) }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('压力测试不足')
    expect(v[0]).toContain('9')
  })

  it('连续 3 轮 difference 为空判发动机疲劳', () => {
    const rounds = engine().stressTest
    rounds[3].difference = ''
    rounds[4].difference = '  '
    rounds[5].difference = ''
    const v = checkStoryEngine(canon({ storyEngine: engine({ stressTest: rounds }) }))
    expect(v).toEqual([expect.stringContaining('发动机疲劳')])
  })

  it('连续 3 轮 difference 与上轮高度相似判发动机疲劳（含仅差空白）', () => {
    const rounds = engine().stressTest
    rounds[4].difference = '换了一张地图打更强的敌人'
    rounds[5].difference = '换了一张地图打更强的敌人'
    rounds[6].difference = '换了 一张地图打 更强的敌人'
    rounds[7].difference = '换了一张地图打更强的敌人'
    const v = checkStoryEngine(canon({ storyEngine: engine({ stressTest: rounds }) }))
    expect(v).toEqual([expect.stringContaining('发动机疲劳')])
    expect(v[0]).toContain('第 6-8 轮')
  })

  it('仅连续 2 轮复读不判疲劳', () => {
    const rounds = engine().stressTest
    rounds[4].difference = '同一句复读'
    rounds[5].difference = '同一句复读'
    expect(checkStoryEngine(canon({ storyEngine: engine({ stressTest: rounds }) }))).toEqual([])
  })
})

describe('checkCharacterEngines', () => {
  it('主角与 major 卡八问齐全返回空违规列表', () => {
    const c = canon({
      protagonist: '甲',
      cards: [cardWithEngine('甲', 'major', fullEngine()), cardWithEngine('乙', 'major', fullEngine()), cardWithEngine('丙', 'secondary')]
    })
    expect(checkCharacterEngines(c)).toEqual([])
  })

  it('主角卡缺 engine 判违规', () => {
    const v = checkCharacterEngines(canon({ protagonist: '甲', cards: [cardWithEngine('甲', 'major')] }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('甲')
    expect(v[0]).toContain('缺人物发动机八问')
  })

  it('major 卡 withoutProtagonist 为空判违规（无主角测试）', () => {
    const v = checkCharacterEngines(canon({
      protagonist: '甲',
      cards: [cardWithEngine('甲', 'major', fullEngine()), cardWithEngine('乙', 'major', { ...fullEngine(), withoutProtagonist: ' ' })]
    }))
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('乙')
    expect(v[0]).toContain('无主角测试')
  })

  it('secondary 卡缺 engine 不判（只校验核心角色）', () => {
    const c = canon({ protagonist: '甲', cards: [cardWithEngine('甲', 'major', fullEngine()), cardWithEngine('丁', 'secondary')] })
    expect(checkCharacterEngines(c)).toEqual([])
  })

  it('无角色卡的 canon 返回空', () => {
    expect(checkCharacterEngines(canon())).toEqual([])
  })
})
