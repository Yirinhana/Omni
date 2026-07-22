// 伏笔台账（分层记忆的叙事债务层）——纯函数层。
// 设计定稿：docs/superpowers/specs/2026-07-21-foreshadow-ledger-design.md
// canon 管"是什么"（权威设定），本层管"还没兑现什么"（叙事债务）。
// dropped 留痕不删（防误杀后无从追查）；全部函数不可变返回。

import type { CanonForeshadowPlan } from './storyCanon'

/** 共享工作区里的台账文件名（按书隔离：{ "<bookId>": ForeshadowEntry[] }）。 */
export const FORESHADOW_FILE = 'foreshadow.json'

export interface ForeshadowEntry {
  id: string                    // fs-<timestamp>-<rand>
  text: string                  // 伏笔内容一句话（"林晚的钥匙每天重新长锈"）
  plantedChapter: number        // 埋设章（1-based）
  plannedPayoff?: string        // 计划兑现区间（"第 4-6 章" / "卷二末"），可空
  status: 'open' | 'paid' | 'dropped'
  payoffChapter?: number        // 兑现章
  createdAt: string
  paidAt?: string
  /** canon 计划项尚未真正落进正文时为 0；到达 plantAt 后更新为实际章号。 */
  plantAt?: string
  payoffAt?: string
  servesMystery?: string
  source?: 'canon-plan'
}

/** foreshadow.json 的整文件结构：台账按书隔离，key = 书库 id。 */
export type ForeshadowStore = Record<string, ForeshadowEntry[]>

export interface ForeshadowPromptPosition {
  currentSegments?: readonly string[]
  segmentOrder?: readonly string[]
  isFinalVolume?: boolean
}

/**
 * 登记一条伏笔。text 去空白后与原列表里任意条目同文（含已终态的留痕）→ 不重复加，
 * 原样返回传入引用（调用方以 `next === list` 判"没加"）。
 */
export function addForeshadow(
  list: ForeshadowEntry[],
  text: string,
  plantedChapter: number,
  plannedPayoff?: string
): ForeshadowEntry[] {
  const src = list || []
  const t = (text || '').trim()
  if (!t) return src
  if (src.some(e => e.text.trim() === t)) return src
  const entry: ForeshadowEntry = {
    id: `fs-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text: t,
    plantedChapter,
    ...(plannedPayoff?.trim() ? { plannedPayoff: plannedPayoff.trim() } : {}),
    status: 'open',
    createdAt: new Date().toISOString()
  }
  return [...src, entry]
}

function normalizedPlan(plan: CanonForeshadowPlan): CanonForeshadowPlan | null {
  const content = (plan?.content || '').trim()
  const plantAt = (plan?.plantAt || '').trim()
  const payoffAt = (plan?.payoffAt || '').trim()
  if (!content || !plantAt || !payoffAt) return null
  const servesMystery = (plan.servesMystery || '').trim()
  return { content, plantAt, payoffAt, ...(servesMystery ? { servesMystery } : {}) }
}

function entryMatchesPlan(entry: ForeshadowEntry, plan: CanonForeshadowPlan): boolean {
  return entry.plantAt === plan.plantAt
    && entry.payoffAt === plan.payoffAt
    && entry.plannedPayoff === plan.payoffAt
    && (entry.servesMystery || '') === (plan.servesMystery || '')
}

/**
 * 把 canon 伏笔表同步到当前书台账。未埋设且已从 canon 删除的计划可安全移除；
 * 已埋设/已终态的条目保留叙事债务与历史。手工同文条目优先，不重复造账。
 */
export function syncForeshadowPlan(
  list: ForeshadowEntry[],
  plans: readonly CanonForeshadowPlan[]
): ForeshadowEntry[] {
  const src = list || []
  const desired = new Map<string, CanonForeshadowPlan>()
  for (const raw of plans || []) {
    const plan = normalizedPlan(raw)
    if (plan && !desired.has(plan.content)) desired.set(plan.content, plan)
  }

  let changed = false
  const next: ForeshadowEntry[] = []
  const consumed = new Set<string>()
  for (const entry of src) {
    if (entry.source !== 'canon-plan') {
      next.push(entry)
      continue
    }
    const plan = desired.get(entry.text.trim())
    if (!plan) {
      if (entry.plantedChapter > 0 || entry.status !== 'open') next.push(entry)
      else changed = true
      continue
    }
    consumed.add(plan.content)
    if (entry.status !== 'open') {
      next.push(entry)
      continue
    }
    const updated: ForeshadowEntry = {
      ...entry,
      plantAt: entry.plantedChapter > 0 ? entry.plantAt : plan.plantAt,
      payoffAt: plan.payoffAt,
      plannedPayoff: plan.payoffAt,
      servesMystery: plan.servesMystery || undefined
    }
    if (!entryMatchesPlan(entry, { ...plan, plantAt: updated.plantAt || plan.plantAt })) changed = true
    next.push(updated)
  }

  for (const plan of desired.values()) {
    if (consumed.has(plan.content) || next.some(entry => entry.text.trim() === plan.content)) continue
    changed = true
    next.push({
      id: `fs-plan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text: plan.content,
      plantedChapter: 0,
      plannedPayoff: plan.payoffAt,
      status: 'open',
      createdAt: new Date().toISOString(),
      plantAt: plan.plantAt,
      payoffAt: plan.payoffAt,
      servesMystery: plan.servesMystery,
      source: 'canon-plan'
    })
  }
  return changed ? next : src
}

/** 到达或越过计划弧段时，把尚未落地的 canon 计划记为本章埋设。 */
export function activateForeshadowPlans(
  list: ForeshadowEntry[],
  currentSegments: readonly string[],
  segmentOrder: readonly string[],
  currentChapter: number
): ForeshadowEntry[] {
  const src = list || []
  const order = new Map(segmentOrder.map((id, index) => [id, index]))
  const currentRanks = currentSegments.map(id => order.get(id)).filter((rank): rank is number => rank !== undefined)
  const currentRank = currentRanks.length ? Math.max(...currentRanks) : -1
  let changed = false
  const next = src.map(entry => {
    if (entry.source !== 'canon-plan' || entry.status !== 'open' || entry.plantedChapter > 0 || !entry.plantAt) return entry
    const plantRank = order.get(entry.plantAt)
    const reached = plantRank !== undefined
      ? currentRank >= plantRank
      : currentSegments.includes(entry.plantAt)
    if (!reached) return entry
    changed = true
    return { ...entry, plantedChapter: Math.max(1, currentChapter) }
  })
  return changed ? next : src
}

/** 标记兑现。找不到或已是终态（paid/dropped）→ null（调用方照实说，不动台账）。 */
export function payoffForeshadow(list: ForeshadowEntry[], id: string, chapter: number): ForeshadowEntry[] | null {
  const src = list || []
  const idx = src.findIndex(e => e.id === id)
  if (idx < 0 || src[idx].status !== 'open') return null
  const next = src.slice()
  next[idx] = { ...src[idx], status: 'paid', payoffChapter: chapter, paidAt: new Date().toISOString() }
  return next
}

/** 标记废弃（留痕不删）。找不到或已是终态 → null。 */
export function dropForeshadow(list: ForeshadowEntry[], id: string): ForeshadowEntry[] | null {
  const src = list || []
  const idx = src.findIndex(e => e.id === id)
  if (idx < 0 || src[idx].status !== 'open') return null
  const next = src.slice()
  next[idx] = { ...src[idx], status: 'dropped' }
  return next
}

export function openForeshadows(list: ForeshadowEntry[]): ForeshadowEntry[] {
  return (list || []).filter(e => e.status === 'open')
}

/**
 * plannedPayoff 是否覆盖 currentChapter（"第 4-6 章"区间 / "第 5 章"单章）。
 * "卷二末"这类不带章号的写法解析不了 → 不算临近（宁漏不误标）。
 */
export function plannedPayoffCovers(plannedPayoff: string | undefined, currentChapter: number): boolean {
  if (!plannedPayoff) return false
  const range = plannedPayoff.match(/第\s*(\d+)\s*[-–—~至到]\s*(\d+)\s*章/)
  if (range) {
    const a = Number(range[1])
    const b = Number(range[2])
    return currentChapter >= Math.min(a, b) && currentChapter <= Math.max(a, b)
  }
  const single = plannedPayoff.match(/第\s*(\d+)\s*章/)
  return !!single && Number(single[1]) === currentChapter
}

/**
 * 渲染给史官的【未兑现伏笔】块：只渲染 open 条目；plannedPayoff 覆盖
 * currentChapter 的置顶标【临近兑现】。无 open 条目返回 ''（不注空块）。
 */
export function formatForeshadowsForPrompt(
  list: ForeshadowEntry[],
  currentChapter: number,
  position: ForeshadowPromptPosition = {}
): string {
  const currentSegments = new Set(position.currentSegments || [])
  const order = new Map((position.segmentOrder || []).map((id, index) => [id, index]))
  const currentRanks = [...currentSegments].map(id => order.get(id)).filter((rank): rank is number => rank !== undefined)
  const currentRank = currentRanks.length ? Math.max(...currentRanks) : -1
  const open = openForeshadows(list).filter(entry =>
    !entry.plantAt || entry.plantedChapter > 0 || currentSegments.has(entry.plantAt))
  if (!open.length) return ''

  const tagFor = (entry: ForeshadowEntry): { tag: string; priority: number } => {
    if (entry.payoffAt === '末卷' && position.isFinalVolume) return { tag: '【末卷兑现】', priority: 0 }
    if (entry.payoffAt && currentSegments.has(entry.payoffAt)) return { tag: '【本段兑现】', priority: 0 }
    const payoffRank = entry.payoffAt ? order.get(entry.payoffAt) : undefined
    if (payoffRank !== undefined && currentRank > payoffRank) return { tag: '【兑现逾期】', priority: 0 }
    if (entry.plantAt && currentSegments.has(entry.plantAt) && entry.plantedChapter === currentChapter) {
      return { tag: '【本段埋设】', priority: 1 }
    }
    if (plannedPayoffCovers(entry.plannedPayoff, currentChapter)) return { tag: '【临近兑现】', priority: 2 }
    return { tag: '', priority: 3 }
  }
  const tagged = open.map((entry, index) => ({ entry, index, ...tagFor(entry) }))
    .sort((a, b) => a.priority - b.priority || a.index - b.index)
  const rows = tagged.map(({ entry, tag }) => {
    const planted = entry.plantedChapter > 0
      ? `埋于第 ${entry.plantedChapter} 章`
      : `计划于 ${entry.plantAt || '未定弧段'} 埋设`
    const payoff = entry.payoffAt || entry.plannedPayoff
    return `- ${tag}（${planted}）${entry.text}${payoff ? `（计划兑现：${payoff}）` : ''}`
  })
  return `【未兑现伏笔（叙事债务：标“本段埋设”的要自然放入表面细节；标“兑现”的要用剧情收束，别点破“伏笔”二字）】\n${rows.join('\n')}\n`
}
