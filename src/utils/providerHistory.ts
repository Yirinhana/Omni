// 对话历史 → 供应商 messages 数组（OpenAI 兼容）。
//
// 原生 function calling 的协议保真：assistant.tool_calls 与 role:"tool" 必须成对回灌，
// 否则她看不见自己上一轮调了哪个工具、传了什么参数——只看得见自己的 reply 和一段
// 被拍平的【系统观察】。这正是"同一件事打转三次"要靠外部 recentActionKeys 熔断的根因。
//
// flat 模式是降级通道（供应商不支持 tools 时）：把工具调用与回执写成自然语言观察，
// 至少让她知道自己调过什么。

export interface HistoryEntry {
  role: 'user' | 'assistant' | 'note'
  text: string
  /** 这条 note 承载的工具调用（原始工具名与参数，非人话化的展示名） */
  toolCall?: { id: string; name: string; args: Record<string, unknown> }
  /** 工具回执正文 */
  toolResult?: string
}

export interface ProviderToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export interface ProviderMessage {
  role: 'user' | 'assistant' | 'tool'
  content: string
  tool_calls?: ProviderToolCall[]
  tool_call_id?: string
}

export type HistoryMode = 'native' | 'flat'

const NO_RESULT_PLACEHOLDER = '（该工具没有回执）'

function toProviderToolCall(c: NonNullable<HistoryEntry['toolCall']>): ProviderToolCall {
  return { id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args ?? {}) } }
}

export function toProviderMessages(entries: HistoryEntry[], mode: HistoryMode): ProviderMessage[] {
  const out: ProviderMessage[] = []

  for (const e of entries) {
    if (e.role === 'user') {
      out.push({ role: 'user', content: e.text })
      continue
    }
    if (e.role === 'assistant') {
      out.push({ role: 'assistant', content: e.text })
      continue
    }

    // note：可能是纯系统观察，也可能承载一次工具调用
    if (!e.toolCall) {
      out.push({ role: 'user', content: `【系统观察】${e.text}` })
      continue
    }

    const result = e.toolResult?.trim() ? e.toolResult : NO_RESULT_PLACEHOLDER

    if (mode === 'flat') {
      const args = JSON.stringify(e.toolCall.args ?? {})
      out.push({ role: 'user', content: `【系统观察】你调用了 ${e.toolCall.name}（参数 ${args}），回执：${result}` })
      continue
    }

    // 紧邻的上一条 assistant 还没挂工具调用 → 合并（协议上一条 assistant 消息可同时有正文与 tool_calls）
    const prev = out[out.length - 1]
    if (prev && prev.role === 'assistant' && !prev.tool_calls) {
      prev.tool_calls = [toProviderToolCall(e.toolCall)]
    } else {
      out.push({ role: 'assistant', content: '', tool_calls: [toProviderToolCall(e.toolCall)] })
    }
    out.push({ role: 'tool', tool_call_id: e.toolCall.id, content: result })
  }

  return out
}
