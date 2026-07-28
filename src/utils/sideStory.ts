// 番外与世界线分支的纯函数层。
// 设计稿：docs/superpowers/specs/2026-07-28-side-story-branch-design.md
//
// 两种形态（补白 / if 线）共用一条生成链，差别只在候选 prompt 与约束块。
// 这个文件只放不碰 IPC 的部分，方便单测。

import type { ExportBook, ExportChapter } from './platformExport'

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
}

/** 藏本索引里挂在母书条目下的摘要（正文快照另存，索引只放门牌） */
export interface SideStoryIndexEntry {
  id: string
  title: string
  kind: SideStoryKind
  chapterCount: number
  totalWords: number
  createdAt: string
}

export function toSideStoryIndexEntry(story: SideStory): SideStoryIndexEntry {
  return {
    id: story.id,
    title: story.title,
    kind: story.kind,
    chapterCount: story.chapters.length,
    totalWords: story.chapters.reduce((sum, c) => sum + (c.wordCount || 0), 0),
    createdAt: story.createdAt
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
