// 规则级权限：回答"哪些事砚秋可以自己干、哪些必须请公子示下、哪些不许干"。
// 规则按序匹配、后写优先（对齐 opencode permission 语义），'*' 通配所有工具。
// 有自带确认流的工具（delete_book/cancel_pipeline/archive_book）不走这张表。

export type PermissionDecision = 'allow' | 'ask' | 'deny'

export interface PermissionRule {
  tool: string
  decision: PermissionDecision
}

/** 默认规则：读/查全放行；改圣经、定稿设定、推 GitHub 必须请示。 */
export const DEFAULT_PERMISSION_RULES: PermissionRule[] = [
  { tool: '*', decision: 'allow' },
  { tool: 'update_canon', decision: 'ask' },
  { tool: 'author_setting', decision: 'ask' },
  { tool: 'kb_push', decision: 'ask' }
]

/** 自带哨兵确认流的工具：规则表不重复接管（它们的确认语义更重，照原路走）。 */
export const TOOLS_WITH_OWN_CONFIRM: readonly string[] = ['delete_book', 'cancel_pipeline', 'archive_book']

/** 按"后写优先"解析某工具的决策；不在表里（或被自带确认接管）→ allow。 */
export function resolveDecision(rules: readonly PermissionRule[] | undefined, toolName: string): PermissionDecision {
  if (TOOLS_WITH_OWN_CONFIRM.includes(toolName)) return 'allow'
  const list = rules?.length ? rules : DEFAULT_PERMISSION_RULES
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i]
    if (r.tool === toolName || r.tool === '*') return r.decision
  }
  return 'allow'
}
