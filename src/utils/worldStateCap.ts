// 世界状态注入侧的确定性上限（百万字体检 C）。
//
// worldState 的 unresolved_foreshadowing 与 key_items 由档案师逐章追加，没有任何上限。
// 写到第 300 章时，这两块会变成几百行注入每一章的史官 prompt——不致命（1M 窗口撑得住），
// 但烧钱且稀释注意力（真正该被看见的是当前卷的冲突，不是 280 章前的一件旧道具）。
//
// 这里只截"注入视图"，绝不改档案师的权威存档——档案师每章拿全量、返回全量替换，
// 喂它截断视图会让旧条目静默消失。store 侧的滚动摘要归 G7.8。

export const MAX_FORESHADOW_IN_PROMPT = 12
export const MAX_KEY_ITEMS_IN_PROMPT = 15

export interface WorldStateView {
  plot_state?: string
  unresolved_foreshadowing?: string[]
  resolved_foreshadowing?: string[]
  key_items?: Record<string, unknown>
  timeline_advance?: string
  [key: string]: unknown
}

export interface CappedWorldState {
  state: WorldStateView
  omittedForeshadow: number
  omittedKeyItems: number
}

export function capWorldStateLists(
  raw: unknown,
  opts?: { maxForeshadow?: number; maxKeyItems?: number }
): CappedWorldState {
  if (!raw || typeof raw !== 'object') {
    return { state: {}, omittedForeshadow: 0, omittedKeyItems: 0 }
  }
  const maxF = opts?.maxForeshadow ?? MAX_FORESHADOW_IN_PROMPT
  const maxK = opts?.maxKeyItems ?? MAX_KEY_ITEMS_IN_PROMPT

  const src = raw as WorldStateView
  const state: WorldStateView = { ...src }
  let omittedForeshadow = 0
  let omittedKeyItems = 0

  if (Array.isArray(src.unresolved_foreshadowing) && src.unresolved_foreshadowing.length > maxF) {
    omittedForeshadow = src.unresolved_foreshadowing.length - maxF
    state.unresolved_foreshadowing = src.unresolved_foreshadowing.slice(-maxF)
  }

  if (src.key_items && typeof src.key_items === 'object') {
    const entries = Object.entries(src.key_items)
    if (entries.length > maxK) {
      omittedKeyItems = entries.length - maxK
      state.key_items = Object.fromEntries(entries.slice(-maxK))
    }
  }

  return { state, omittedForeshadow, omittedKeyItems }
}
