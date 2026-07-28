// 明暗线剧情架构·期 1：canon 明线书/暗线书的程序校验。
// 设计见 docs/superpowers/specs/2026-07-22-ming-an-lines-and-workbench-plan.md §1.3/§1.6。
// 只报警不阻断——违规列表进日志（"明暗线校验⚠ …"），是否触发修订轮期 3 再定。
// 字段整体缺失（旧 canon）一律跳过，向后兼容；模型给了字段但内容不达标才报。

import type { CanonCard, CanonForeshadowPlan, StoryCanon } from './storyCanon'

/** 去空白归一（模型偶尔只改空格/换行，那也算没区别） */
import { normalizeCanonKey } from './canonKeyMatch'
import { resolveDarkLineAnchor } from './darkLineAnchor'

const norm = (s: string) => (s || '').replace(/\s+/g, '')

/** 卷的最小结构（期 2 新增 segments：本卷覆盖的明线弧段 id），避免反向引用 composable 的 LongVolume */
export interface PlotLineVolume {
  segments?: string[]
}

/** stateDelta 四维硬结构（与不可逆变量同源） */
const DELTA_KEYS = ['地位', '关系', '能力', '真相'] as const

function hiddenKnowledge(canon: StoryCanon): Array<{ label: string; text: string }> {
  return [
    ...(canon.mysteries || []).map(mystery => ({ label: 'mystery.answer', text: mystery.answer })),
    ...(canon.darkLine || []).flatMap(event => [
      { label: `${event.id || '?'} truth`, text: event.truth },
      { label: `${event.id || '?'} mask.readerBlind`, text: event.mask?.readerBlind || '' }
    ]),
    { label: 'villainPlan.truePlan', text: canon.villainPlan?.truePlan || '' }
  ]
}

function hiddenFragments(text: string): string[] {
  const compacted = norm(text)
  const clauses = String(text || '')
    .split(/[，。；、！？：\s]/)
    .map(norm)
    .filter(fragment => fragment.length >= 6)
  return [...new Set([...(compacted.length >= 6 ? [compacted] : []), ...clauses])]
}

export function hiddenKnowledgeLeakSources(canon: StoryCanon, text: string): string[] {
  const content = norm(text)
  if (!content) return []
  return hiddenKnowledge(canon)
    .filter(item => {
      const hiddenText = norm(item.text)
      if (content === hiddenText && hiddenText) return true
      if (content.length < 6) return false
      return hiddenFragments(item.text).some(fragment =>
        content.includes(fragment) || fragment.includes(content)
      )
    })
    .map(item => item.label)
}

function foreshadowLeakSources(canon: StoryCanon, plan: CanonForeshadowPlan): string[] {
  return hiddenKnowledgeLeakSources(canon, plan.content)
}

function publicWritingField(canon: StoryCanon, value: string, fallback: string): string {
  const text = String(value || '').trim()
  return text && hiddenKnowledgeLeakSources(canon, text).length === 0 ? text : fallback
}

/** 写作侧安全边界：直接携带谜底/truth/readerBlind 的计划不许进入伏笔台账与史官。 */
export function safeForeshadowPlansForWriting(canon: StoryCanon): CanonForeshadowPlan[] {
  return (canon.foreshadowPlan || []).filter(plan => foreshadowLeakSources(canon, plan).length === 0)
}

/**
 * 明暗线校验：
 * 明线——段数≥1；每段四维至少一维实质变化；相邻段 result 与下段 goal 不得逐字相同（弧段链相叠）。
 * 暗线——每条事件至少一个交汇点；withSegment 必须匹配明线段 id；遮罩 readerSees/readerBlind
 *        都必填且不得相同（"可见即全泄"的废话）；truth 不得与 readerSees 逐字相同。
 * 闭环——endingPlan.conditionList 每条至少被一个 servesCondition 覆盖（原文匹配，空白归一）。
 * 伏笔——plantAt/payoffAt 必须引用明线段且前者严格早于后者；每条 mystery 至少有一条计划服务。
 * 返回违规描述列表（空 = 全过）。
 */
export function checkPlotLines(canon: StoryCanon): string[] {
  const violations: string[] = []
  const bright = canon.brightLine
  const dark = canon.darkLine

  // ── 明线书 ──
  if (bright) {
    if (bright.length < 1) {
      violations.push('明线书为空：brightLine 至少要有一段弧段（比卷细、比章粗，一段 3-8 章）')
    }
    for (const seg of bright) {
      const hasDelta = DELTA_KEYS.some(k => (seg.stateDelta?.[k] || '').trim())
      if (!hasDelta) violations.push(`明线段${seg.id || '?'}四维（地位/关系/能力/真相）无实质变化：真空段，弧没有往前推`)
    }
    // 弧段链相叠：N 段开局须承接 N-1 段 result，但逐字相同（去空白）= 换说法原地踏步
    for (let i = 1; i < bright.length; i++) {
      if (norm(bright[i].goal) && norm(bright[i].goal) === norm(bright[i - 1].result)) {
        violations.push(`明线段${bright[i].id || i + 1}的 goal 与上一段 result 逐字相同：弧段链相叠铁律（承接上段结果，但不许同义复读）`)
      }
    }
  }

  // ── 暗线书 + 条件闭环 ──
  // 空数组不是"没有暗线需求"——本书有谜题/反派计划却零暗线事件 = 暗线缺失（真机 v22：
  // 暗线被错写成明线段 D1-D6、darkLine 空，校验放行、核销空转）
  if (dark !== undefined && dark.length === 0 && ((canon.mysteries || []).length > 0 || canon.villainPlan?.truePlan)) {
    violations.push('暗线书为空：本书有谜题/反派计划却没有一条暗线事件——暗线是剧情承重层，必须按谜题逐条立事件')
  }
  if (dark) {
    const segIds = new Set((bright || []).map(s => s.id))
    for (const ev of dark) {
      const label = `暗线事件${ev.id || '?'}`
      if (!ev.intersections.length) {
        violations.push(`${label}没有交汇点：暗线自嗨，读者永远感知不到`)
      } else if (bright) {
        for (const x of ev.intersections) {
          if (!segIds.has(x.withSegment)) {
            violations.push(`${label}交汇点 withSegment="${x.withSegment}" 匹配不到任何明线段 id`)
          }
        }
      }
      const sees = (ev.mask?.readerSees || '').trim()
      const blind = (ev.mask?.readerBlind || '').trim()
      if (!sees || !blind) {
        violations.push(`${label}遮罩不完整：mask.readerSees 与 readerBlind 都必填`)
      } else if (norm(sees) === norm(blind)) {
        violations.push(`${label}遮罩写了"可见即全泄"的废话：readerSees 与 readerBlind 内容相同`)
      }
      if (norm(ev.truth) && norm(ev.truth) === norm(sees)) {
        violations.push(`${label}读者可见层与真相层逐字相同：可见即全泄，遮罩形同虚设`)
      }
    }
    // 闭环：每条终局条件至少一个暗线事件服务它（按原文匹配，含空白归一）
    const conditions = canon.endingPlan?.conditionList || []
    if (conditions.length) {
      // v54 实测：模型会在条件原文上自行增删括号注释（两个方向都出现过），
      // 逐字相等把 14 项好引用判成违规、闸恒为 0 —— 用 canon 键归一比对。
      const served = new Set(dark.map(d => normalizeCanonKey(d.servesCondition || '')).filter(Boolean))
      for (const c of conditions) {
        if (!served.has(normalizeCanonKey(c))) violations.push(`终局条件「${c.slice(0, 30)}」没有暗线事件服务：servesCondition 闭环断裂`)
      }
    }
  }

  // ── 伏笔计划（字段缺失=旧 canon，整段跳过；显式空数组则按新 schema 校验） ──
  if (canon.foreshadowPlan) {
    const segmentOrder = new Map((bright || []).map((segment, index) => [segment.id, index]))
    const mysteryByNorm = new Map((canon.mysteries || []).map(mystery => [normalizeCanonKey(mystery.question), mystery.question]))
    const servedMysteries = new Set<string>()
    for (let index = 0; index < canon.foreshadowPlan.length; index++) {
      const item = canon.foreshadowPlan[index]
      const label = `伏笔计划F${index + 1}`
      const content = (item.content || '').trim()
      const plantAt = (item.plantAt || '').trim()
      const payoffAt = (item.payoffAt || '').trim()
      if (!content) violations.push(`${label}内容为空：没有可供读者看见并在后文回想的线索`)
      const leakSources = foreshadowLeakSources(canon, item)
      if (leakSources.length) {
        violations.push(`${label}内容直接携带隐藏知识（${leakSources.join('、')}）：禁止借伏笔计划把谜底/truth/readerBlind 送进史官`)
      }
      // v55 实测：模型把埋设/兑现点写成**暗线 id**（payoffAt="D2"/"D5"）。
      // 只报"匹配不到明线段 id"没法行动——作者看不出是写错 id 还是伏笔本身有问题。
      // 暗线自己写着它与哪一段明线交汇，按数据映射回去，真相才露出来：
      // F3 埋在 B3、兑现写 D2 而 D2 交汇于 B2 → 兑现早于埋设，是时序倒置。
      const plantAnchor = segmentOrder.has(plantAt) ? plantAt : (resolveDarkLineAnchor(plantAt, dark || []) ?? plantAt)
      const payoffAnchor = segmentOrder.has(payoffAt) ? payoffAt : (resolveDarkLineAnchor(payoffAt, dark || []) ?? payoffAt)
      if (plantAnchor !== plantAt) violations.push(`${label} plantAt="${plantAt}" 用的是暗线 id，应写明线段 id（该暗线交汇于 ${plantAnchor}）`)
      if (payoffAnchor !== payoffAt) violations.push(`${label} payoffAt="${payoffAt}" 用的是暗线 id，应写明线段 id（该暗线交汇于 ${payoffAnchor}）`)
      const plantIndex = segmentOrder.get(plantAnchor)
      const payoffIndex = payoffAnchor === '末卷' ? (bright || []).length : segmentOrder.get(payoffAnchor)
      if (plantIndex === undefined) violations.push(`${label} plantAt="${plantAt || '（空）'}" 匹配不到任何明线段 id`)
      if (payoffIndex === undefined) violations.push(`${label} payoffAt="${payoffAt || '（空）'}" 匹配不到任何明线段 id，且不是“末卷”`)
      if (plantIndex !== undefined && payoffIndex !== undefined && plantIndex >= payoffIndex) {
        violations.push(`${label}时序倒置：plantAt=${plantAt} 必须严格早于 payoffAt=${payoffAt}`)
      }
      const mysteryKey = normalizeCanonKey(item.servesMystery || '')
      if (mysteryKey) {
        if (mysteryByNorm.has(mysteryKey)) servedMysteries.add(mysteryKey)
        else violations.push(`${label} servesMystery="${item.servesMystery}" 匹配不到 mysteries 中的 question 原文`)
      }
    }
    for (const [mysteryKey, question] of mysteryByNorm) {
      if (!servedMysteries.has(mysteryKey)) {
        violations.push(`核心谜题「${question.slice(0, 30)}」没有伏笔计划服务：每条 mystery 至少要有一条 foreshadowPlan`)
      }
    }
  }

  return violations
}

// ── 明暗线剧情架构·期 2：章级程序切片（不靠模型） ──
// 设计见同规划书 §1.4 第 4/6 条。红线：truth 与 mask.readerBlind 一个字都不许进
// 写给史官的任何文本——切片在这里就不给，不靠模型自觉。

/**
 * 该卷 segments 按章序比例切分给章：第 i 章落进第 floor(i × 段数 / 章数) 段。
 * 弧段按序铺满全卷，段界随实际章数自然对齐（段比章多时末段可能轮空，属正常）。
 * 卷无 segments 或 canon 无明线 → []（向后兼容旧书）。
 */
export function segmentsForChapter(
  canon: StoryCanon | null | undefined,
  volumes: PlotLineVolume[],
  volumeIndex: number,
  chapterPosInVolume: number,
  chapterCountInVolume: number
): string[] {
  if (!canon?.brightLine?.length || chapterCountInVolume < 1) return []
  if (chapterPosInVolume < 0 || chapterPosInVolume >= chapterCountInVolume) return []
  const volSegs = volumes[volumeIndex]?.segments || []
  if (!volSegs.length) return []
  const segIdx = Math.min(volSegs.length - 1, Math.floor(chapterPosInVolume * volSegs.length / chapterCountInVolume))
  return [volSegs[segIdx]]
}

/** 交汇 note 只把可观察动作交给写作侧；破折号后的解释通常就是作者真相。 */
export function publicIntersectionNote(note: string): string {
  const visible = String(note || '').split(/——|--/)[0]
    .split(/[，；](?=(?:实际|实则|真正|这说明|这意味着|原因是|因为))/)[0]
    .trim()
  return visible || '以读者可观察的异常动作露头，不解释原因'
}

/**
 * 同一明线段跨多章时，把该段的暗线交汇点按 canon 顺序轮转分配，每项只交给一章。
 * 这样史官拿到的是本章明确交付项，而不是整卷每章重复的一长串暗示。
 */
export function darkIntersectionsForChapter(
  canon: StoryCanon | null | undefined,
  volumes: PlotLineVolume[],
  volumeIndex: number,
  chapterPosInVolume: number,
  chapterCountInVolume: number
): Array<{ surface: string; form: string; note: string; readerSees: string }> {
  const segmentIds = segmentsForChapter(canon, volumes, volumeIndex, chapterPosInVolume, chapterCountInVolume)
  if (!canon?.darkLine?.length || !segmentIds.length) return []
  const assigned: Array<{ surface: string; form: string; note: string; readerSees: string }> = []
  for (const segmentId of segmentIds) {
    const chapterPositions = Array.from({ length: chapterCountInVolume }, (_, index) => index)
      .filter(index => segmentsForChapter(canon, volumes, volumeIndex, index, chapterCountInVolume).includes(segmentId))
    const localPosition = chapterPositions.indexOf(chapterPosInVolume)
    if (localPosition < 0 || !chapterPositions.length) continue
    const intersections = canon.darkLine.flatMap(event => (event.intersections || [])
      .filter(intersection => intersection.withSegment === segmentId)
      .map(intersection => ({
        surface: publicWritingField(canon, event.surface, '可观察的反常现象'),
        form: intersection.form,
        note: publicWritingField(canon, publicIntersectionNote(intersection.note), '用动作露头，不解释原因'),
        readerSees: publicWritingField(canon, event.mask?.readerSees || '', '读者只看到表面异常')
      })))
    for (let index = 0; index < intersections.length; index++) {
      if (index % chapterPositions.length === localPosition) assigned.push(intersections[index])
    }
  }
  return assigned
}

/**
 * 本章暗线切片：本章落进的弧段所命中的暗线交汇点，渲染给史官。
 * 只含 surface/露头形式/读者可见侧——truth 与 mask.readerBlind 绝不进输出。无命中 → ''。
 */
export function buildDarkSlice(
  canon: StoryCanon | null | undefined,
  volumes: PlotLineVolume[],
  volumeIndex: number,
  chapterPosInVolume: number,
  chapterCountInVolume: number
): string {
  return darkIntersectionsForChapter(canon, volumes, volumeIndex, chapterPosInVolume, chapterCountInVolume)
    .map(item => `- 本章必须落实的暗线露头：${item.surface}（形式：${item.form}；正文动作：${item.note}；读者此时只可见：${item.readerSees}）`)
    .join('\n')
}

/** 把 mask.readerBlind 切成泄露 marker：按标点切分取 ≥6 字片段（最多 3 段）——同 hiddenLine.answerMarkers 的思路 */
function blindMarkers(readerBlind: string): string[] {
  return readerBlind
    .split(/[，。；、！？：\s]/)
    .map(s => s.trim())
    .filter(s => s.length >= 6)
    .slice(0, 3)
}

/** 遮罩泄露闸：本章涉及暗线事件的 mask.readerBlind 片段出现在正文即算泄露，返回命中片段。 */
export function findMaskLeaks(
  text: string,
  canon: StoryCanon | null | undefined,
  volumes: PlotLineVolume[],
  volumeIndex: number,
  chapterPosInVolume: number,
  chapterCountInVolume: number
): string[] {
  if (!text) return []
  const segIds = new Set(segmentsForChapter(canon, volumes, volumeIndex, chapterPosInVolume, chapterCountInVolume))
  if (!segIds.size || !canon?.darkLine?.length) return []
  const hits = new Set<string>()
  for (const ev of canon.darkLine) {
    if (!(ev.intersections || []).some(x => segIds.has(x.withSegment))) continue
    for (const marker of blindMarkers(ev.mask?.readerBlind || '')) {
      if (text.includes(marker)) hits.add(marker)
    }
  }
  return [...hits]
}

// ── SK-FORGE v4.0 采纳：故事发动机 + 人物发动机八问的程序校验 ──
// 与 checkPlotLines 同风格：只报警不阻断，返回违规描述列表（空 = 全过）。
// 与明暗线字段不同：发动机是新书的承重结构，缺失即判违规（不做旧 canon 跳过）。

/** 弱相似度启发式：空白归一后逐字相同 / 互相包含 / 字符二元组 Dice 重合度 ≥ 0.6 即视为"高度相似"。
 *  只是防"同义复读"的粗筛，会漏判改写得勤快的复读，也会误伤措辞相近的真差异——宁可误报不可漏报的场景不适用，这里只喂日志。 */
function highlySimilar(a: string, b: string): boolean {
  const x = norm(a)
  const y = norm(b)
  if (!x || !y) return false
  if (x === y || x.includes(y) || y.includes(x)) return true
  if (x.length < 4 || y.length < 4) return false
  const bigrams = (s: string) => {
    const set = new Set<string>()
    for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2))
    return set
  }
  const bx = bigrams(x)
  const by = bigrams(y)
  let overlap = 0
  for (const g of bx) if (by.has(g)) overlap++
  return (2 * overlap) / (bx.size + by.size) >= 0.6
}

/**
 * 故事发动机校验（SK-FORGE v4.0 采纳）：
 * - storyEngine 缺失、cycle 为空、或 fuels 不足 2 类 → 违规（禁止只靠"换地图+更强敌人"）；
 * - 压力测试不足 10 轮 → 违规；
 * - 连续 3 轮 difference 为空或与上一轮高度相似（弱启发式，见 highlySimilar 注释）→ 判"发动机疲劳"。
 */
export function checkStoryEngine(canon: StoryCanon): string[] {
  const violations: string[] = []
  const engine = canon.storyEngine
  if (!engine) {
    return ['故事发动机缺失：storyEngine 必填——这本书靠什么一直写下去（循环结构+燃料+10 轮压力测试）没有答案']
  }
  if (!(engine.cycle || '').trim()) {
    violations.push('故事发动机 cycle 为空：五拍循环（主动行动→阶段成果→局面改变→新代价/真相/对手→更高目标）没有结合本书设定写清')
  }
  const fuels = (engine.fuels || []).map(f => (f || '').trim()).filter(Boolean)
  if (fuels.length < 2) {
    violations.push(`故事发动机燃料不足：fuels 只有 ${fuels.length} 类（成长/谜团/关系/势力至少两类持续供能，禁止只靠"换地图+更强敌人"）`)
  }
  const rounds = engine.stressTest || []
  if (rounds.length < 10) {
    violations.push(`故事发动机压力测试不足：stressTest 只有 ${rounds.length} 轮，必须模拟跑满 10 轮证明发动机不熄火`)
  }
  // 发动机疲劳：连续 3 轮"与上轮的本质差异"为空或与上一轮高度相似 = 发动机在同义复读空转
  let streakStart = -1
  let streak = 0
  const flush = (endIndex: number) => {
    if (streak >= 3) {
      violations.push(`发动机疲劳：第 ${rounds[streakStart]?.round ?? streakStart + 1}-${rounds[endIndex]?.round ?? endIndex + 1} 轮连续 ${streak} 轮的 difference 为空或与上一轮高度相似——循环在同义复读，没有真正的新增量`)
    }
  }
  for (let i = 0; i < rounds.length; i++) {
    const diff = (rounds[i].difference || '').trim()
    const fatigued = !diff || (i > 0 && highlySimilar(diff, rounds[i - 1].difference || ''))
    if (fatigued) {
      if (streak === 0) streakStart = i
      streak++
    } else {
      flush(i - 1)
      streak = 0
    }
  }
  flush(rounds.length - 1)
  return violations
}

/** 核心角色范围：主角卡 + cards 中 major 卡的前 4 张（canon 约定主角色在前，至多 5 张；反派通常已在其中）。
 *  secondary 龙套不要求八问，避免校验噪声。 */
function coreEngineCards(canon: StoryCanon): CanonCard[] {
  const picked: typeof canon.cards = []
  const protagonistCard = canon.cards.find(c => c.name === canon.protagonist || (c.aliases || []).includes(canon.protagonist))
  if (protagonistCard) picked.push(protagonistCard)
  for (const card of canon.cards) {
    if (picked.length >= 5) break
    if (card.role === 'major' && !picked.includes(card)) picked.push(card)
  }
  return picked
}

/**
 * 人物发动机八问校验（SK-FORGE v4.0 采纳）：
 * 核心角色（主角卡 + major 前 4 张）缺 engine，或 engine.withoutProtagonist 为空 → 违规。
 * 无主角测试答不上来的角色是依附主角的摆件，写正文时一定会塌。
 */
export function checkCharacterEngines(canon: StoryCanon): string[] {
  const violations: string[] = []
  for (const card of coreEngineCards(canon)) {
    if (!card.engine) {
      violations.push(`核心角色「${card.name}」缺人物发动机八问：engine 必填——答不上八问的角色是摆件不是发动机`)
      continue
    }
    if (!(card.engine.withoutProtagonist || '').trim()) {
      violations.push(`核心角色「${card.name}」无主角测试为空：主角消失 30 天他会做什么答不上来——他依附主角存在，没有自己的推进线`)
    }
  }
  return violations
}
