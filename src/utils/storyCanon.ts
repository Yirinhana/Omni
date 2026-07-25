// 故事 Canon v2 —— 统一人物模型。
// 设计见 docs/superpowers/specs/2026-07-05-story-canon-v2-design.md + ~/.claude/plans/streamed-sleeping-hickey.md
//
// 一个角色一张卡（cards[]，开书前定全部主次角色，含自描述属性/关系/动机主线）。
// roster[] 花名册（含龙套，动态增长，达阈值自动提级建卡）。
// 角色状态（位置/存亡）单独存 story_status.json，是人物状态的唯一来源。
// ledger[] 只记非人物事实（物品/世界事件）。

export interface CanonCardMotivation {
  core: string          // 核心动机
  root: string          // 动机根源（逻辑起点）
  throughLine: string   // 贯穿纲领（大致会怎么做）
  redLine: string       // 底线（绝不会做，抓 OOC）
  evolution: string     // 允许的合理转变（防止把黑化/洗白误判为崩坏）
}

// ── SK-FORGE v4.0 采纳：人物发动机八问（可选，缺省不报错） ──
// 在 want/need/fear 三件套之上补"此刻可执行"的行动层：回答不上来的角色是摆件不是发动机。
export interface CanonCardEngine {
  currentWant: string        // ① 此刻最想得到什么（必须落到可执行行动，"维护秩序/追求力量"式空泛目标不合格）
  whyNow: string             // ② 为什么现在必须行动
  fearLosing: string         // ③ 最害怕失去什么
  means: string              // ④ 愿意用什么手段
  neverDo: string            // ⑤ 绝对不愿做什么
  misjudgment: string        // ⑥ 关键误判（他坚信但读者知道是错的事）
  withoutProtagonist: string // ⑦ 无主角测试：主角消失 30 天，他会做什么（答不上 = 依附主角的摆件）
  whoSuffers: string         // ⑧ 他成功后谁受损（没有受损者的成功没有张力）
}

export interface CanonCard {
  name: string
  aliases: string[]
  role: 'major' | 'secondary'
  gender?: string
  race?: string
  appearance?: string
  background?: string
  attributes: Record<string, string>   // ★ 自描述：克苏鲁填序列/途径，武侠填境界/武功，都市填身份/职业
  personality?: string
  speechStyle?: string                  // 惯用语·说话习惯（供史官写对白）
  relationships: Array<{ who: string; as: string }>
  motivation: CanonCardMotivation
  secret?: string
  // ── 三层反推架构·书层（从性格+结局反推的动机四件套，全部可选，缺省不报错） ──
  arc?: string    // 结局画面：他最终走到哪一步
  want?: string   // 表层想要什么
  need?: string   // 深层缺什么（真正的动机）
  fear?: string   // 最怕失去什么
  engine?: CanonCardEngine  // SK-FORGE v4.0 采纳：人物发动机八问（可选，缺省不报错）
}

export interface RosterEntry {
  name: string
  brief: string
  hasCard: boolean
  firstChapter: number
  appearances: number
}

export interface CanonVillainPlan { who: string; truePlan: string; publicCover?: string; whyNow?: string }
export interface CanonMystery { question: string; answer: string; revealBy?: string }
export type LedgerEntryType = 'item' | 'event'   // v2：只记非人物事实
export interface LedgerEntry { chapter: number; type: LedgerEntryType; subject: string; fact: string }

/** 终局计划：书层宪法。终局画面 + 代价 + 终局条件清单（分配到卷去集齐）+ 全书节奏带 */
export interface EndingPlan {
  finalState: string        // 终局画面：主角结局状态（到哪一步/凭什么）
  cost: string              // 代价：主角为结局付出了什么
  conditionList: string[]   // 终局条件清单：大结局前必须集齐的条件（卷间汇报"已集 X/Y"的 Y）
  pacingCurve?: string      // 全书节奏带，如"开局快-卷三蓄势慢-末卷爆发快"
}

// ── SK-FORGE v4.0 采纳：故事发动机 + 10 轮压力测试（可选，缺省不报错） ──
// 发动机回答"这本书靠什么一直写下去"：循环结构 + 持续供能的燃料 + 模拟跑 10 轮证明不熄火。
export interface StoryEngineStressRound {
  round: number        // 轮次 1..10
  newGoal: string      // 本轮新目标
  newObstacle: string  // 本轮新阻力
  difference: string   // 与上一轮的本质差异（不许"换地图+更强敌人"式复读）
  stateChange: string  // 本轮改变的长期状态
}

export interface StoryEngine {
  cycle: string          // 循环结构：主角主动行动→阶段成果→局面改变→新代价/真相/对手→更高目标
  fuels: string[]        // 四类燃料：成长/谜团/关系/势力——至少两类持续供能
  stressTest: StoryEngineStressRound[]  // 模拟发动机跑 10 轮的压力测试
}

// ── 明暗线剧情架构·期 1（设计见 specs/2026-07-22-ming-an-lines-and-workbench-plan.md §1.3） ──

/** 明线书·弧段：比卷细、比章粗（一段 3-8 章），读者可见的那条主线 */
export interface BrightSegment {
  id: string            // 段号 B1..Bn（解析缺省自动补）
  volumeHint?: string   // 大致落在哪卷（如"约第1卷"）
  goal: string          // 本段主角的目标（他自以为在追求什么）
  actions: string       // 关键行动线（怎么一步步做）
  result: string        // 本段结果（成了什么/败了什么）；第 N 段开局 = 第 N-1 段 result
  stateDelta: {         // 四维硬结构：每段至少一维有实质变化，不许原地踏步
    地位?: string
    关系?: string
    能力?: string
    真相?: string
  }
  readerEvents: string[] // 读者真能看见的事件（不许把暗线真相写进来）
}

/** 暗线与明线的交汇点：暗线事件在哪段、以什么形式露头 */
export interface DarkEventIntersection {
  withSegment: string   // 引用的明线段 id（如 B2）
  form: '直接碰撞' | '暗示' | '巧合伪装' | string
  note: string          // 以什么具体形式露头（不许只写"在此交汇"）
}

/** 暗线书·事件：只写真相+事件，不写台词场景（扛漂移） */
export interface DarkEvent {
  id: string            // 事件号 D1..Dn（解析缺省自动补）
  surface: string       // 表面发生了什么（明线可见的那层）
  truth: string         // 底下的真相（规划层全知，史官受限）
  intersections: DarkEventIntersection[]  // 至少一个交汇点（无交汇 = 暗线自嗨）
  mask: {
    readerSees: string  // 此点读者可见的内容（必填）
    readerBlind: string // 此点读者不可见的内容（必填）
  }
  revealBy?: string     // 预计揭示窗口（如"约第3卷"）
  servesCondition?: string  // 服务的终局条件（conditionList 条目原文，可空）
}

/** canon 伏笔计划：内容只写读者可见的线索，不得携带谜底或暗线不可见侧。 */
export interface CanonForeshadowPlan {
  content: string
  plantAt: string
  payoffAt: string
  servesMystery?: string
}

export interface StoryCanon {
  version: number
  updatedAt: string
  protagonist: string   // 主角正式名（canonGuard 用它锚定父母角色校正）
  cards: CanonCard[]
  roster: RosterEntry[]
  villainPlan?: CanonVillainPlan
  mysteries: CanonMystery[]
  endingDirection: string
  endingPlan?: EndingPlan   // 三层反推架构·书层（可选，缺省不报错）
  storyEngine?: StoryEngine // SK-FORGE v4.0 采纳：故事发动机+10 轮压力测试（可选，缺省不报错）
  brightLine?: BrightSegment[]  // 明线书（可选，缺省不报错，向后兼容）
  darkLine?: DarkEvent[]        // 暗线书（可选，缺省不报错，向后兼容）
  foreshadowPlan?: CanonForeshadowPlan[] // 伏笔铺设/回收表（可选，旧 canon 缺省跳过）
  ledger: LedgerEntry[]
}

// ── 角色状态（独立文件 story_status.json） ──
export type AliveState = '活' | '死' | '囚' | '失踪'
export interface CharStatus {
  location: string
  aliveState: AliveState
  situation: string
  knows: string
  relationToProtagonist: string
  sinceChapter: number
}
export type StoryStatus = Record<string, CharStatus>

export function createEmptyCanon(): StoryCanon {
  return { version: 2, updatedAt: '', protagonist: '', cards: [], roster: [], mysteries: [], endingDirection: '', ledger: [] }
}

/** 主角卡里标注的父母 canonical 名（供 canonGuard 锚定"母亲X/父亲X"校正） */
export function protagonistParents(canon: StoryCanon): { mother?: string; father?: string } {
  const card = findCard(canon, canon.protagonist)
  if (!card) return {}
  const out: { mother?: string; father?: string } = {}
  for (const r of card.relationships || []) {
    if (!out.mother && /母亲|妈|娘/.test(r.as)) out.mother = r.who
    if (!out.father && /父亲|爸/.test(r.as)) out.father = r.who
  }
  return out
}

export function emptyMotivation(): CanonCardMotivation {
  return { core: '', root: '', throughLine: '', redLine: '', evolution: '' }
}

// ── SK-FORGE v4.0 采纳：新增字段的宽容规整（缺字段给空值不报错，非对象整体缺省） ──
// 接线点：useAutoNovel.ts 的 coerceCard / coerceCanon（父代理统一接入）。

/** 角色卡发动机八问：宽容规整，raw 非对象 → undefined（旧卡向后兼容） */
export function coerceCardEngine(raw: any): CanonCardEngine | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  return {
    currentWant: String(raw.currentWant || ''),
    whyNow: String(raw.whyNow || ''),
    fearLosing: String(raw.fearLosing || ''),
    means: String(raw.means || ''),
    neverDo: String(raw.neverDo || ''),
    misjudgment: String(raw.misjudgment || ''),
    withoutProtagonist: String(raw.withoutProtagonist || ''),
    whoSuffers: String(raw.whoSuffers || '')
  }
}

/** 故事发动机：宽容规整，raw 非对象 → undefined（旧 canon 向后兼容）；轮次号缺失按数组序补 */
export function coerceStoryEngine(raw: any): StoryEngine | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  return {
    cycle: String(raw.cycle || ''),
    fuels: Array.isArray(raw.fuels) ? raw.fuels.map(String).filter(Boolean) : [],
    stressTest: Array.isArray(raw.stressTest)
      ? raw.stressTest.map((r: any, i: number) => ({
          round: Number.isFinite(Number(r?.round)) && Number(r.round) > 0 ? Number(r.round) : i + 1,
          newGoal: String(r?.newGoal || ''),
          newObstacle: String(r?.newObstacle || ''),
          difference: String(r?.difference || ''),
          stateChange: String(r?.stateChange || '')
        }))
      : []
  }
}

/** 按正式名或别名找角色卡 */
export function findCard(canon: StoryCanon, name: string): CanonCard | undefined {
  const n = (name || '').trim()
  return canon.cards.find(c => c.name === n || (c.aliases || []).includes(n))
}

/** 花名册 upsert：已有则登场计数 +1，没有则新增（不可变返回） */
export function upsertRoster(canon: StoryCanon, name: string, chapter: number, brief = ''): StoryCanon {
  const n = (name || '').trim()
  if (!n) return canon
  const roster = canon.roster.map(r => ({ ...r }))
  const hit = roster.find(r => r.name === n)
  if (hit) {
    hit.appearances += 1
    if (brief && !hit.brief) hit.brief = brief
  } else {
    roster.push({ name: n, brief, hasCard: !!findCard(canon, n), firstChapter: chapter, appearances: 1 })
  }
  return { ...canon, roster, updatedAt: new Date().toISOString() }
}

/** 是否该把某花名册角色提级建卡：还没卡且登场达阈值 */
export function shouldPromote(entry: RosterEntry, threshold = 3): boolean {
  return !entry.hasCard && entry.appearances >= threshold
}

/** ledger 追加（只增不删，去重） */
export function appendLedger(canon: StoryCanon, entry: LedgerEntry): StoryCanon {
  const dup = canon.ledger.some(e => e.subject === entry.subject && e.type === entry.type && e.chapter === entry.chapter)
  if (dup) return canon
  return { ...canon, ledger: [...canon.ledger, entry], updatedAt: new Date().toISOString() }
}

/** 从状态表列出已死角色名 */
export function deadCharacters(status: StoryStatus): string[] {
  return Object.entries(status).filter(([, s]) => s.aliveState === '死').map(([name]) => name)
}

/** 把（相关）角色卡格式化进 prompt。relevantNames 为空则输出全部主次卡摘要。
 *  includeVillainPlan=false 时不追加【反派真实计划】——写正文的史官保持限知视角，看不到反派底牌 */
export function formatCardsForPrompt(canon: StoryCanon, relevantNames?: string[], opts?: { includeVillainPlan?: boolean }): string {
  let cards = canon.cards
  if (relevantNames && relevantNames.length) {
    const want = new Set(relevantNames.map(s => s.trim()))
    cards = canon.cards.filter(c => want.has(c.name) || (c.aliases || []).some(a => want.has(a)))
  }
  const parts: string[] = []
  if (cards.length) {
    parts.push('【角色卡·唯一权威：姓名/属性/关系/动机不得另造或漂移】')
    for (const c of cards) {
      const attrs = Object.entries(c.attributes || {}).map(([k, v]) => `${k}:${v}`).join('，')
      const rel = c.relationships.map(r => `${r.who}=${r.as}`).join('，')
      const lines = [
        `- ${c.name}${c.aliases?.length ? `（别名：${c.aliases.join('、')}）` : ''}${attrs ? ` 【${attrs}】` : ''}`,
        c.personality ? `  性格：${c.personality}` : '',
        c.speechStyle ? `  说话习惯：${c.speechStyle}` : '',
        rel ? `  关系：${rel}` : '',
        c.motivation?.core ? `  动机：${c.motivation.core}${c.motivation.redLine ? `（底线：${c.motivation.redLine}）` : ''}` : ''
      ].filter(Boolean)
      parts.push(lines.join('\n'))
    }
  }
  if (opts?.includeVillainPlan !== false && canon.villainPlan?.truePlan) parts.push(`【反派真实计划·唯一】\n${canon.villainPlan.who}：${canon.villainPlan.truePlan}${canon.villainPlan.whyNow ? `\n为什么是现在：${canon.villainPlan.whyNow}` : ''}`)
  return parts.join('\n\n')
}

/**
 * 从格式化后的设定圣经文本里剥掉【人物卡】段（洞8）：
 * 有了角色卡后，bible 只保留世界（规则/派系/物品/时间线），人物唯一权威是 canon.cards，
 * 双份人物信息会互相打架。
 */
export function stripBibleCharacterSection(bibleText: string): string {
  if (!bibleText) return bibleText
  // 段落以 【人物卡】 开头，延伸到下一个 【 或文本末尾
  return bibleText.replace(/【人物卡】[\s\S]*?(?=【|$)/g, '').replace(/\n{3,}/g, '\n\n').trim()
}

/** 把状态表里"谁已死/在哪"格式化进规划层 prompt */
export function formatStatusForPrompt(status: StoryStatus): string {
  const rows = Object.entries(status).map(([name, s]) => `- ${name}：${s.aliveState}${s.location ? ` @${s.location}` : ''}${s.situation ? `（${s.situation}）` : ''}`)
  if (!rows.length) return ''
  return '【角色当前状态·规划必须一致，不得让已死角色行动/被寻找（除非显式复活）】\n' + rows.join('\n')
}

/**
 * 明暗线剧情架构·期 2：明线书/暗线书格式化进 prompt。
 * includeTruth=true（规划层：卷纲编剧/对账）输出暗线全本（surface/交汇点/truth/revealBy）；
 * includeTruth=false（写作层）永不输出 truth 与 mask.readerBlind——红线，史官受限视角。
 * 无明线书且无暗线书（旧 canon）返回 ''，向后兼容。
 */
export function formatPlotLinesForPrompt(canon: StoryCanon | null | undefined, opts?: { includeTruth?: boolean }): string {
  if (!canon) return ''
  const parts: string[] = []
  if (canon.brightLine?.length) {
    const rows = canon.brightLine.map(s => {
      const delta = Object.entries(s.stateDelta || {}).filter(([, v]) => (v || '').trim()).map(([k, v]) => `${k}:${v}`).join('，')
      return `- ${s.id}${s.volumeHint ? `（${s.volumeHint}）` : ''} 目标：${s.goal}｜行动：${s.actions}｜结果：${s.result}${delta ? `｜状态变化：${delta}` : ''}`
    })
    parts.push(`【明线书·弧段链（读者可见的主线，按序相叠：第N段开局=第N-1段结果）】\n${rows.join('\n')}`)
  }
  if (canon.darkLine?.length) {
    const includeTruth = opts?.includeTruth === true
    const rows = canon.darkLine.map(ev => {
      const xs = (ev.intersections || []).map(x => `${x.withSegment}（${x.form}：${x.note}）`).join('、')
      const base = `- ${ev.id} 表面：${ev.surface}｜交汇：${xs || '（无）'}｜读者只见：${ev.mask?.readerSees || ''}${ev.revealBy ? `｜揭示窗口：${ev.revealBy}` : ''}`
      // truth 只在规划层出现；写作层此处被结构性剥除（mask.readerBlind 两层都不给——规划层用不到）
      return includeTruth ? `${base}｜真相：${ev.truth}` : base
    })
    parts.push(`【暗线书·事件（明线之下推进，未到期只埋不揭）】\n${rows.join('\n')}`)
  }
  if (canon.foreshadowPlan?.length) {
    const rows = canon.foreshadowPlan.map((item, index) =>
      `- F${index + 1} ${item.plantAt} 埋设 → ${item.payoffAt} 兑现：${item.content}${item.servesMystery ? `｜服务谜题：${item.servesMystery}` : ''}`)
    parts.push(`【伏笔计划表（卷章规划须为埋设与兑现留位置；不得提前解释）】\n${rows.join('\n')}`)
  }
  return parts.join('\n\n')
}
