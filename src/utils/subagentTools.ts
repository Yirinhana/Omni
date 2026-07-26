// 子代理的只读工具集（A2-4）。
//
// 子代理此前是"单发 prompt"——无工具、无循环，拿不到书里任何实际内容，
// 只能靠派发时喂进去的那点 context 干活。史官改一段正文得先由主循环把正文贴给它，
// 审读官通读全章得靠人工搬运。GOAL 写的"指挥子代理"因此一直没兑现。
//
// **只读是硬边界**：子代理没有权限体系、没有确认流、没有工具日志卡，
// 给它写权限等于开了一条绕过所有闸门的路。也不许递归派子代理（无限套娃）。

export interface SubagentToolSchema {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

/** 子代理单次任务里最多几轮工具调用 */
export const MAX_SUBAGENT_ROUNDS = 4

function tool(name: string, description: string, parameters: Record<string, unknown>): SubagentToolSchema {
  return { type: 'function', function: { name, description, parameters } }
}

export const SUBAGENT_TOOL_SCHEMAS: SubagentToolSchema[] = [
  tool('read_chapter', '读某一章的正文（1 起始章号）。要评点/改写/核对情节时先读原文，不要凭想象作答。', {
    type: 'object',
    properties: { number: { type: 'integer', minimum: 1 } },
    required: ['number']
  }),
  tool('list_foreshadows', '列出本书尚未兑现的伏笔台账。', {
    type: 'object',
    properties: {}
  }),
  tool('read_canon', '读故事圣经摘要（主角、角色卡名单、结局走向、未揭谜题）。', {
    type: 'object',
    properties: {}
  })
]

const ALLOWED = new Set(SUBAGENT_TOOL_SCHEMAS.map(t => t.function.name))

export function isSubagentToolAllowed(name: string): boolean {
  return ALLOWED.has(name)
}

/** 解析工具调用参数；坏 JSON 返回 null——子代理跑挂不该拖垮主循环。 */
export function parseSubagentArgs(raw: string): Record<string, unknown> | null {
  const text = String(raw || '').trim()
  if (!text) return {}
  try {
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}
