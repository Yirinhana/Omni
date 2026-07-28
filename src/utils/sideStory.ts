// 番外与世界线分支的纯函数层。
// 设计稿：docs/superpowers/specs/2026-07-28-side-story-branch-design.md
//
// 两种形态（补白 / if 线）共用一条生成链，差别只在候选 prompt 与约束块。
// 这个文件只放不碰 IPC 的部分，方便单测。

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
