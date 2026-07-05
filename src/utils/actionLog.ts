// 行动逻辑表（批二·动机双层的动态半边）。
// 每章从档案师输出提取"谁做了什么、为什么、靠什么"，追加进 story_actions.json；
// 写下一章时把相关角色最近几条行动注入（行为连续性）；
// 与角色卡 motivation（core/redLine/evolution）比对由档案师顺路完成（motivation_conflicts）。
// 设计见 specs/2026-07-05-story-canon-v2-design.md §5。

export interface ChapterAction {
  chapter: number
  who: string
  action: string
  immediateMotive: string
  condition: string
  servesCore: string
}

export interface ActionLog { entries: ChapterAction[] }

/** 宽容解析档案师输出的行动数组（缺 who/action 的丢弃） */
export function coerceActions(raw: unknown, chapter: number): ChapterAction[] {
  if (!Array.isArray(raw)) return []
  return raw.map((a: any) => ({
    chapter,
    who: String(a?.who || '').trim(),
    action: String(a?.action || '').trim(),
    immediateMotive: String(a?.immediateMotive || '').trim(),
    condition: String(a?.condition || '').trim(),
    servesCore: String(a?.servesCore || '').trim()
  })).filter(a => a.who && a.action)
}

export function appendActions(log: ActionLog, actions: ChapterAction[]): ActionLog {
  if (!actions.length) return log
  return { entries: [...log.entries, ...actions] }
}

/** 指定角色们的最近 N 条行动（按章序，旧在前新在后） */
export function recentActionsFor(log: ActionLog, names: string[], n: number): ChapterAction[] {
  const want = new Set(names.map(s => s.trim()).filter(Boolean))
  if (!want.size) return []
  const hits = log.entries.filter(e => want.has(e.who))
  return hits.slice(-n)
}

export function formatActionsForPrompt(actions: ChapterAction[]): string {
  if (!actions.length) return ''
  const rows = actions.map(a => `- 第${a.chapter}章 ${a.who}：${a.action}${a.immediateMotive ? `（动机：${a.immediateMotive}）` : ''}`)
  return '【相关角色近期行动·行为要连续，动机不得无故反转】\n' + rows.join('\n')
}
