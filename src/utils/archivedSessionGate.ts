// 归档会话的执行层只读闸。
//
// 2026-07-28 静态审计 P1 第三条：提示词里声称"归档会话只读"，但执行层没有这道闸——
// 工具门控取的是**当前聚焦管线**。于是在一本已归档的书的会话里，"重写第 3 章"、
// 记本书记忆、加伏笔、派子代理读书，都可能落到**另一部正在创作的书**上。
//
// 提示词不是闸。模型不听、或者确定性兜底绕过它，事就出了。这道闸放在执行层、
// 在所有工具的必经之路上，且是**白名单制**：没列进来的一律拦，
// 这样以后新加的写工具默认是安全的，不会因为忘了更新黑名单而漏出去。

/** 归档会话里允许的动作：读、导出、删除、改名，以及纯查询/聊天类。 */
const ARCHIVED_ALLOWED = new Set<string>([
  // 读这本书
  'read_chapter',
  // 处置这本书本身
  'export_book', 'delete_book', 'rename_book',
  // 纯查询与界面动作，不写任何书
  'list_tasks', 'switch_book', 'list_schedules',
  'web_search', 'web_fetch', 'navigate_view', 'update_plan',
  'kb_pull', 'switch_profile'
])

export function isArchivedSession(input: {
  /** 本会话绑定的书（杂谈会话为 null） */
  sessionBookId: string | null | undefined
  /** 当前聚焦管线所属的书 */
  liveBookId: string | null | undefined
  hasLiveSeed: boolean
}): boolean {
  if (!input.sessionBookId) return false          // 杂谈会话本来就该能开新书
  // 只有"会话绑的书正是当前在写的那本"才算活书会话
  return !(input.hasLiveSeed && input.sessionBookId === input.liveBookId)
}

/** 白名单制：没列进来的一律拦，新加的写工具默认安全。 */
export function allowedInArchivedSession(toolName: string): boolean {
  return ARCHIVED_ALLOWED.has(toolName)
}
