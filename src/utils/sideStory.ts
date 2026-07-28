// 番外与世界线分支的纯函数层。
// 设计稿：docs/superpowers/specs/2026-07-28-side-story-branch-design.md
//
// 两种形态（补白 / if 线）共用一条生成链，差别只在候选 prompt 与约束块。
// 这个文件只放不碰 IPC 的部分，方便单测。

import type { ExportBook, ExportChapter } from './platformExport'
import type { ConsistencyIssue } from './consistencyAuditResult'
import { evidenceSkeleton } from './evidenceMatch'

export type SideStoryKind = 'fill' | 'ifline'

export interface SideStoryCandidate {
  /** 番外名 */
  name: string
  /** 它写什么 */
  premise: string
  /** 代价或看点 */
  hook: string
  /** 读者感受 */
  readerFeel: string
}

export interface SideStoryCandidateSet {
  /** 恰好 3 个 */
  candidates: SideStoryCandidate[]
  /** candidates 下标 0-2 */
  recommended: number
}

/** 候选数：与创意竞技场的三强同形，多截少弃 */
const CANDIDATE_COUNT = 3

function coerceCandidate(raw: unknown): SideStoryCandidate | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const name = String(r.name ?? '').trim()
  const premise = String(r.premise ?? '').trim()
  // name/premise 是主键：没有它们这条候选没法选也没法写
  if (!name || !premise) return null
  return {
    name,
    premise,
    hook: String(r.hook ?? '').trim(),
    readerFeel: String(r.readerFeel ?? '').trim()
  }
}

export function coerceSideStoryCandidates(raw: unknown): SideStoryCandidateSet | null {
  if (!raw || typeof raw !== 'object') return null
  const list = (raw as Record<string, unknown>).candidates
  if (!Array.isArray(list)) return null
  const candidates = list.slice(0, CANDIDATE_COUNT).map(coerceCandidate)
  if (candidates.length < CANDIDATE_COUNT || candidates.some(c => c === null)) return null
  const rawIndex = Number((raw as Record<string, unknown>).recommended)
  // 推荐下标越界就落回 0：不因为一个数字废掉整份候选
  const recommended = Number.isInteger(rawIndex) && rawIndex >= 0 && rawIndex < CANDIDATE_COUNT ? rawIndex : 0
  return { candidates: candidates as SideStoryCandidate[], recommended }
}

/**
 * 两种形态的硬约束块，直接进 prompt。
 *
 * 补白与 if 线的**唯一实质差别**就在这里：
 * - 补白：同一条世界线，正文全部事实锁死，只能填缝
 * - if 线：另一条世界线，分歧点之前锁死，之后必须付出代价
 *
 * 两者共有的一条：谜底与世界的运行规则不变。番外变的是"谁做了什么选择"，
 * 不是"这个世界怎么运转"——后者一改，读者对正文的记忆就废了。
 */
export function buildSideStoryConstraints(
  kind: SideStoryKind,
  opts: { divergeSegmentId?: string } = {}
): string {
  const shared = [
    '- 谜底与暗线真相不变，世界的运行规则不变——番外变的是人物的选择与处境，不是世界怎么运转',
    '- 不得引入正文里没有根据的新设定来解决问题'
  ]
  if (kind === 'fill') {
    return [
      '【番外补白·硬约束】',
      '- 不得与正文任何既成事实冲突：人物生死、时间线、物件状态、已兑现的伏笔',
      '- 不得改写正文已发生的事，只能补正文没写的',
      '- 不得让读者在此处才第一次得知正文里已经交代过的关键信息（那是重复交代，不是补白）',
      ...shared
    ].join('\n')
  }
  const segment = (opts.divergeSegmentId || '').trim() || '最后一段'
  return [
    '【if 线·硬约束】',
    `- 分歧点在 ${segment}：该段之前的正文一字不改，番外从这里另走一条`,
    '- 分歧之后必须付出代价：原结局的代价被免除时，必须换一个等价或更重的代价，不许"既要又要"',
    ...shared
  ].join('\n')
}

/** 番外硬限 2-3 章：短到一章撑不起一次更新，长过三章就该考虑开新书 */
export const SIDE_STORY_MIN_CHAPTERS = 2
export const SIDE_STORY_MAX_CHAPTERS = 3

/** 多的截掉；不足下限返回 null，让调用方重出章纲而不是硬凑 */
export function clampSideStoryChapters<T>(list: readonly T[]): T[] | null {
  if (list.length < SIDE_STORY_MIN_CHAPTERS) return null
  return list.slice(0, SIDE_STORY_MAX_CHAPTERS)
}

/** 正文侧的一章（喂候选/章纲/校雠的原料） */
export interface SideStorySourceChapter {
  index: number
  title: string
  content: string
  summary: string
}

/** 章节梗概总长上限：目标场景是几十万到百万字长篇，800 章的梗概不加限会撑爆上下文 */
export const SIDE_STORY_DIGEST_MAX_CHARS = 6000
/** 单次校雠喂给审计员的正文原文上限 */
export const SIDE_STORY_AUDIT_SOURCE_MAX_CHARS = 8000

function chapterDigestLine(c: SideStorySourceChapter): string {
  const summary = (c.summary || '').trim() || c.content.replace(/\s+/g, '').slice(0, 60)
  return `第${c.index}章 ${c.title}：${summary}`
}

/**
 * 全书章节梗概，带总长上限。
 *
 * 超限时保头尾、略中段：番外最常引用的是开篇设定与结局状态，中段是最能割舍的部分。
 * 被略掉的章数如实写出来，不假装梗概是完整的。
 */
export function buildChapterDigest(
  chapters: readonly SideStorySourceChapter[],
  maxChars: number = SIDE_STORY_DIGEST_MAX_CHARS
): string {
  const lines = chapters.map(chapterDigestLine)
  const joined = lines.join('\n')
  if (joined.length <= maxChars) return joined

  let head = 0
  let tail = 0
  let used = 0
  const reserve = 40 // 给省略行留位
  while (head + tail < lines.length) {
    const takeHead = head <= tail
    const idx = takeHead ? head : lines.length - 1 - tail
    const cost = lines[idx].length + 1
    if (used + cost + reserve > maxChars) break
    used += cost
    if (takeHead) head += 1
    else tail += 1
  }
  if (head === 0 && tail === 0) head = 1
  const omitted = lines.length - head - tail
  if (omitted <= 0) return joined
  return [
    ...lines.slice(0, head),
    `……（中间 ${omitted} 章梗概从略）`,
    ...(tail > 0 ? lines.slice(lines.length - tail) : [])
  ].join('\n')
}

/** 出现在超过这个比例的章里的二元组算常用词，对"这篇番外提到谁"没有分辨力 */
const COMMON_GRAM_DF_RATIO = 0.3

function gramsOf(text: string): Set<string> {
  const skeleton = evidenceSkeleton(text)
  const set = new Set<string>()
  for (let i = 0; i + 2 <= skeleton.length; i += 1) set.add(skeleton.slice(i, i + 2))
  return set
}

/**
 * 按与 focusText 的字面重合度挑出最相关的若干章。
 *
 * 校雠官要判"番外和正文打不打架"，只给一行梗概是够不着的（「老莫说纸烧了 / 后文说藏在
 * 档案室」这类矛盾根本不在一行摘要的可引证范围内）。但全书原文又塞不下，所以按相关性裁剪：
 * 番外提到的人物/地点/物件出现在哪些章，就把哪些章的原文喂过去。
 *
 * 判别方式是字面二元组重合 + 文档频率过滤——出现在大多数章里的二元组（"他的""了一"）先剔掉，
 * 剩下的才是专名一类真正有分辨力的片段。
 */
export function selectRelevantChapters(
  chapters: readonly SideStorySourceChapter[],
  focusText: string,
  maxChars: number = SIDE_STORY_AUDIT_SOURCE_MAX_CHARS
): SideStorySourceChapter[] {
  const list = [...chapters].sort((a, b) => a.index - b.index)
  if (!list.length) return []
  const total = list.reduce((sum, c) => sum + c.content.length, 0)
  if (total <= maxChars) return list

  const focus = gramsOf(focusText)
  const perChapter = list.map(c => gramsOf(c.content))
  const df = new Map<string, number>()
  for (const set of perChapter) {
    for (const g of focus) if (set.has(g)) df.set(g, (df.get(g) || 0) + 1)
  }
  const dfLimit = Math.max(1, Math.floor(list.length * COMMON_GRAM_DF_RATIO))
  let keys = [...focus].filter(g => {
    const n = df.get(g) || 0
    return n > 0 && n <= dfLimit
  })
  // 全被过滤掉（番外用词与正文几乎不重合）时退回全部焦点二元组，宁可粗一点也别退化成随机取章
  if (!keys.length) keys = [...focus]

  const scored = list.map((c, i) => ({
    chapter: c,
    order: i,
    score: keys.reduce((n, g) => n + (perChapter[i].has(g) ? 1 : 0), 0)
  }))
  scored.sort((a, b) => (b.score - a.score) || (a.order - b.order))

  const picked: SideStorySourceChapter[] = []
  let used = 0
  for (const item of scored) {
    if (used >= maxChars) break
    if (picked.length && used + item.chapter.content.length > maxChars) continue
    picked.push(item.chapter)
    used += item.chapter.content.length
  }
  return picked.sort((a, b) => a.index - b.index)
}

/**
 * 校雠官那一侧的"正文原文"文本：选相关章 → 拼成带章号的原文 → 硬截到上限。
 * 返回的字符串同时是引证校验的比对基准——喂出去的是哪一份，校验就拿哪一份，
 * 不能校验一份、发送另一份（那正是"引证对不上"假阳性的来源）。
 */
export function buildAuditSourceText(
  chapters: readonly SideStorySourceChapter[],
  focusText: string,
  maxChars: number = SIDE_STORY_AUDIT_SOURCE_MAX_CHARS
): string {
  const picked = selectRelevantChapters(chapters, focusText, maxChars)
  const text = picked.map(c => `第${c.index}章 ${c.title}\n${c.content.trim()}`).join('\n\n')
  return text.length > maxChars ? text.slice(0, maxChars) : text
}

/** 番外名上限：书架与导出前缀都要显示它，长了就成了一行方向描述 */
export const SIDE_STORY_TITLE_MAX_CHARS = 24

/** 作者自己写方向时没有独立标题来源，取方向前若干字当番外名（选候选时直接用候选的 name） */
export function deriveSideStoryTitle(direction: string): string {
  const trimmed = (direction || '').trim() || '未命名番外'
  return trimmed.length > SIDE_STORY_TITLE_MAX_CHARS
    ? `${trimmed.slice(0, SIDE_STORY_TITLE_MAX_CHARS)}…`
    : trimmed
}

/**
 * 单章校雠留档。
 *
 * status 只有两种，且 `unverified` 绝不等于通过——审计员调用失败、结构坏、引证对不上，
 * 都只能说明"这一章没能核验"，把它记成"核验通过"是把审计失败伪装成审计成功（强假阴性）。
 */
export type SideStoryAuditStatus = 'verified' | 'unverified'

export interface SideStoryChapterAudit {
  chapterIndex: number
  status: SideStoryAuditStatus
  issues: ConsistencyIssue[]
  /** 未能核验时的原因，给面板显示 */
  note?: string
}

export interface SideStoryAuditSummary {
  chapters: number
  verified: number
  unverified: number
  high: number
  medium: number
  low: number
}

export function summarizeSideStoryAudits(
  audits: readonly SideStoryChapterAudit[] = []
): SideStoryAuditSummary {
  const summary: SideStoryAuditSummary = {
    chapters: audits.length, verified: 0, unverified: 0, high: 0, medium: 0, low: 0
  }
  for (const a of audits) {
    if (a.status === 'unverified') summary.unverified += 1
    else summary.verified += 1
    for (const issue of a.issues || []) {
      if (issue.severity === 'high') summary.high += 1
      else if (issue.severity === 'medium') summary.medium += 1
      else summary.low += 1
    }
  }
  return summary
}

export interface SideStoryChapter {
  index: number
  title: string
  content: string
  summary: string
  wordCount: number
}

export interface SideStory {
  id: string
  kind: SideStoryKind
  title: string
  /** 选定的候选，或作者自己写的一句方向 */
  direction: string
  chapters: SideStoryChapter[]
  createdAt: string
  /** 逐章校雠留档：抓到的问题与"未能核验"标记都要落盘，不落盘就等于没抓 */
  consistencyAudits?: SideStoryChapterAudit[]
}

/** 藏本索引里挂在母书条目下的摘要（正文快照另存，索引只放门牌） */
export interface SideStoryIndexEntry {
  id: string
  title: string
  kind: SideStoryKind
  chapterCount: number
  totalWords: number
  createdAt: string
  /** 高危矛盾条数（列表上要能一眼看见，不必展开正文） */
  highIssueCount?: number
  /** 未能核验的章数（审计失败，不是审计通过） */
  unverifiedChapters?: number
}

export function toSideStoryIndexEntry(story: SideStory): SideStoryIndexEntry {
  const audits = story.consistencyAudits || []
  const summary = summarizeSideStoryAudits(audits)
  return {
    id: story.id,
    title: story.title,
    kind: story.kind,
    chapterCount: story.chapters.length,
    totalWords: story.chapters.reduce((sum, c) => sum + (c.wordCount || 0), 0),
    createdAt: story.createdAt,
    // 没跑过校雠的旧番外不写这两个字段，避免把"没记录"显示成"零问题"
    ...(audits.length ? { highIssueCount: summary.high, unverifiedChapters: summary.unverified } : {})
  }
}

/** 同 id 覆盖、异 id 追加；不改原数组（调用方常把藏本索引当只读的） */
export function upsertSideStoryEntry(
  list: readonly SideStoryIndexEntry[],
  entry: SideStoryIndexEntry
): SideStoryIndexEntry[] {
  const at = list.findIndex(x => x.id === entry.id)
  if (at < 0) return [...list, entry]
  const next = [...list]
  next[at] = entry
  return next
}

/** 导出范围：正文 / 番外 / 正文＋番外 */
export type SideStoryExportScope = 'main' | 'side' | 'both'

/**
 * 拼装导出用的书。
 *
 * platformExport.ts 只管格式化（各平台的章标题约定），拼装归这里——
 * 它已经吃 { title, chapters }，所以"导出范围"在这一层决定就够了，不必去改它。
 *
 * 番外章标题带「番外·<番外名>」前缀：发到平台上接着更新时，读者一眼看得出这是番外。
 */
export function buildExportBook(
  main: { title: string; chapters: readonly ExportChapter[] },
  sides: readonly SideStory[],
  scope: SideStoryExportScope
): ExportBook {
  const sideChapters: ExportChapter[] = sides.flatMap(story =>
    story.chapters.map(c => ({ title: `番外·${story.title} ${c.title}`, content: c.content }))
  )
  const chapters =
    scope === 'main' ? [...main.chapters]
      : scope === 'side' ? sideChapters
        : [...main.chapters, ...sideChapters]
  // 书名始终用母书名：番外是同一本书的更新，不是新书
  return { title: main.title, chapters }
}
