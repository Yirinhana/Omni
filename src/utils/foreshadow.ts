// 伏笔台账（分层记忆的叙事债务层）——纯函数层。
// 设计定稿：docs/superpowers/specs/2026-07-21-foreshadow-ledger-design.md
// canon 管"是什么"（权威设定），本层管"还没兑现什么"（叙事债务）。
// dropped 留痕不删（防误杀后无从追查）；全部函数不可变返回。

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
}

/** foreshadow.json 的整文件结构：台账按书隔离，key = 书库 id。 */
export type ForeshadowStore = Record<string, ForeshadowEntry[]>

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
export function formatForeshadowsForPrompt(list: ForeshadowEntry[], currentChapter: number): string {
  const open = openForeshadows(list)
  if (!open.length) return ''
  const near = open.filter(e => plannedPayoffCovers(e.plannedPayoff, currentChapter))
  const rest = open.filter(e => !plannedPayoffCovers(e.plannedPayoff, currentChapter))
  const row = (e: ForeshadowEntry, nearTag: boolean) =>
    `- ${nearTag ? '【临近兑现】' : ''}（埋于第 ${e.plantedChapter} 章）${e.text}${e.plannedPayoff ? `（计划兑现：${e.plannedPayoff}）` : ''}`
  const rows = [...near.map(e => row(e, true)), ...rest.map(e => row(e, false))]
  return `【未兑现伏笔（叙事债务：埋了就别忘，写正文时自然照应，到期兑现或延期，别点破"伏笔"二字）】\n${rows.join('\n')}\n`
}
