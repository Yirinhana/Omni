import { describe, it, expect } from 'vitest'
import {
  looksLikeHasMoreWork,
  isCeremonyReply,
  isSpinning,
  assessEmptyPromise,
  shouldNudgeHalfDone,
  shouldContinueAfterTool
} from './agentLoopPolicy'

/**
 * 砚秋主循环的决策规则。这些规则原先内联在 runAgentTurn 里（13 个纠缠的状态标志），
 * 每一条都是真机事故换来的，却一行测试都没有——改任何一条都可能静默破掉另一条。
 * 这里把规则本身固化住：注释里的场景就是当年翻车的实例。
 */

describe('assessEmptyPromise', () => {
  it('承诺去办却没带工具 = 空口应承', () => {
    const r = assessEmptyPromise({ reply: '小女子这便去搜。', hasObservation: false, commandPending: true, hasOptions: false })
    expect(r.brokePromise).toBe(true)
    expect(r.isEmptyPromise).toBe(true)
  })

  it('工具已跑完后用"这便"措辞收口不算空口', () => {
    // 真机教训：followUp 轮基于工具结果综合分析是合法收口，措辞不该判死
    const r = assessEmptyPromise({ reply: '这便回公子：查得三条要点…', hasObservation: true, commandPending: false, hasOptions: false })
    expect(r.brokePromise).toBe(false)
  })

  it('收到明确指令却既无工具又无选项 = 躲指令', () => {
    const r = assessEmptyPromise({ reply: '公子说的是。', hasObservation: false, commandPending: true, hasOptions: false })
    expect(r.dodgedCommand).toBe(true)
  })

  it('给了选择卡是合法停点，不算躲指令', () => {
    // 真机实例：公子只说"游戏世界"四字，她给三条种子路子是对的
    const r = assessEmptyPromise({ reply: '公子这题目尚宽，小女子拟了三条路子。', hasObservation: false, commandPending: true, hasOptions: true })
    expect(r.dodgedCommand).toBe(false)
  })

  it('长回复且不带承诺措辞 = 已实质作答，不算躲指令', () => {
    const r = assessEmptyPromise({ reply: '回'.repeat(300), hasObservation: false, commandPending: true, hasOptions: false })
    expect(r.dodgedCommand).toBe(false)
  })

  it('长回复里夹着承诺措辞仍算躲指令——不许用长文遮掩空承诺', () => {
    const r = assessEmptyPromise({ reply: '回'.repeat(300) + '这便去搜。', hasObservation: false, commandPending: true, hasOptions: false })
    expect(r.dodgedCommand).toBe(true)
  })

  it('没有待办指令、也没承诺，就是纯聊天', () => {
    const r = assessEmptyPromise({ reply: '小女子在的。', hasObservation: false, commandPending: false, hasOptions: false })
    expect(r.isEmptyPromise).toBe(false)
  })
})

describe('assessEmptyPromise · 承诺体插字变体', () => {
  // 只验 brokePromise，故 commandPending 置 false（躲指令是另一条路径）
  const promised = (reply: string) =>
    assessEmptyPromise({ reply, hasObservation: false, commandPending: false, hasOptions: false }).brokePromise

  it('自称在前的插字说法本来就能抓（小女子这便…）', () => {
    expect(promised('小女子这便一并办妥三件事。')).toBe(true)
  })

  it('不带自称的插字说法也要抓（原先漏网）', () => {
    expect(promised('这便一并办妥三件事。')).toBe(true)
    expect(promised('这便先去搜一遍。')).toBe(true)
    expect(promised('这就立刻改卷纲。')).toBe(true)
  })

  it('"这便是…"是判断句不是承诺，不许误伤', () => {
    expect(promised('这便是办不到的缘由。')).toBe(false)
  })

  it('否定句是拒绝不是承诺，不许误伤', () => {
    expect(promised('这便不写了，公子另寻他法。')).toBe(false)
  })

  it('呈稿请看不是承诺，不许误伤', () => {
    expect(promised('稿子在此，公子这便瞧瞧。')).toBe(false)
  })
})

describe('shouldNudgeHalfDone', () => {
  const ok = { hasObservation: true, hasOptions: false, nudgeStreak: 0 }

  it('链条中途说还有事要办却没带工具 → 推她继续', () => {
    // 真机实测：读完章说"这便一并办妥三件事"就直接停了（插字变体已纳入承诺体，见下方 describe）
    expect(shouldNudgeHalfDone({ ...ok, reply: '这便一并办妥三件事。' })).toBe(true)
  })

  it('呈稿等公子过目是合法停点，不推', () => {
    expect(shouldNudgeHalfDone({ ...ok, reply: '稿子在此，请公子过目。' })).toBe(false)
  })

  it('已经推过两次就不再推（防死循环）', () => {
    expect(shouldNudgeHalfDone({ ...ok, nudgeStreak: 2, reply: '这便接着办。' })).toBe(false)
  })

  it('长回复视为已实质交代，不推', () => {
    expect(shouldNudgeHalfDone({ ...ok, reply: '这便接着办。' + '详'.repeat(400) })).toBe(false)
  })

  it('链条首轮（还没跑过工具）不走这条规则', () => {
    expect(shouldNudgeHalfDone({ ...ok, hasObservation: false, reply: '这便接着办。' })).toBe(false)
  })

  it('摆了选择卡就停下等公子，不推', () => {
    expect(shouldNudgeHalfDone({ ...ok, hasOptions: true, reply: '这便接着办。' })).toBe(false)
  })
})

describe('shouldContinueAfterTool', () => {
  it('单动作指令办完即收口，不多要一轮总结', () => {
    expect(shouldContinueAfterTool({ reply: '已暂停。', planLeft: 0, multiIntentCommand: false })).toBe(false)
  })

  it('工作单上还有未办步骤 → 继续', () => {
    expect(shouldContinueAfterTool({ reply: '已暂停。', planLeft: 2, multiIntentCommand: false })).toBe(true)
  })

  it('公子的吩咐本身是复合多意图 → 继续', () => {
    expect(shouldContinueAfterTool({ reply: '已暂停。', planLeft: 0, multiIntentCommand: true })).toBe(true)
  })

  it('她明说还有下一步 → 继续', () => {
    expect(shouldContinueAfterTool({ reply: '接下来还要改卷纲。', planLeft: 0, multiIntentCommand: false })).toBe(true)
  })
})

describe('isSpinning', () => {
  it('同一工具同一参数连续第三次 = 打转', () => {
    expect(isSpinning(['read_chapter:{"number":1}', 'read_chapter:{"number":1}'], 'read_chapter:{"number":1}')).toBe(true)
  })

  it('只重复过一次不算打转', () => {
    expect(isSpinning(['read_chapter:{"number":1}'], 'read_chapter:{"number":1}')).toBe(false)
  })

  it('参数变了就不算打转', () => {
    expect(isSpinning(['read_chapter:{"number":1}', 'read_chapter:{"number":1}'], 'read_chapter:{"number":2}')).toBe(false)
  })

  it('中间插了别的工具就不算打转', () => {
    expect(isSpinning(['read_chapter:{"number":1}', 'web_search:{"query":"x"}'], 'read_chapter:{"number":1}')).toBe(false)
  })
})

describe('isCeremonyReply', () => {
  it('短的仪式腔压掉不上屏', () => {
    expect(isCeremonyReply('小女子这便去办。')).toBe(true)
  })

  it('纯问答的短回答不是仪式腔', () => {
    // 真机事故：公子问"在吗"，她答"小女子在的"被当仪式废话吞掉，全程像不理人
    expect(isCeremonyReply('小女子在的。')).toBe(false)
  })

  it('长回复不算仪式腔', () => {
    expect(isCeremonyReply('这便去办。' + '详'.repeat(200))).toBe(false)
  })
})

describe('looksLikeHasMoreWork', () => {
  it('识别出还有后续工作', () => {
    expect(looksLikeHasMoreWork('接下来改卷纲')).toBe(true)
  })

  it('已收口的话不算', () => {
    expect(looksLikeHasMoreWork('已然搁笔，共成三章。')).toBe(false)
  })

  /**
   * v54 双书并发实测：公子说"开一本书…直接完全访问模式跑"，她回
   *   「落种前先把审批模式切到 auto，免得每步都来扰你。」
   * 切完模式就收口了——种子没落，公子得再推一句才发车。
   *
   * "X 前先 Y" 是"我在做前置步骤、正事还没办"的常见说法，
   * 规则却只认"先 X 然后 Y"。同一个意思换个语序就漏。
   */
  it('「X 前先 Y」= 正事还没办（v54 实测：切完模式就收口的根因）', () => {
    expect(looksLikeHasMoreWork('落种前先把审批模式切到 auto，免得每步都来扰你。')).toBe(true)
    expect(looksLikeHasMoreWork('在发车之前先把文风范本导进来。')).toBe(true)
    expect(looksLikeHasMoreWork('动笔前，先把卷纲那处矛盾平了。')).toBe(true)
  })

  it('已经是完成体的"之前"不误判（说的是过去，不是待办）', () => {
    expect(looksLikeHasMoreWork('这一稿比之前干净多了。')).toBe(false)
    expect(looksLikeHasMoreWork('之前那版已经作废。')).toBe(false)
  })
})
