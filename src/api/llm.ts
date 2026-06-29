import { invoke } from "@tauri-apps/api/core"
import type { AgentResponse } from "@/types"

// ─────────────────────────────────────────────────────────────────────────────
// 非流式调用（直连 MiniMax/DeepSeek API，经 Rust 后端）
// ─────────────────────────────────────────────────────────────────────────────
export async function invokeAgent(role: string, request: {
  system: string
  messages: Array<{ role: string; content: string }>
  temperature?: number
  maxTokens?: number
}): Promise<AgentResponse> {
  try {
    const result = await invoke<{ success: boolean; content: string; usage: any }>("invoke_llm", {
      agentWorkspace: role,
      request: {
        system: request.system,
        messages: request.messages,
        temperature: request.temperature ?? 0.7,
        max_tokens: request.maxTokens ?? 2000
      }
    })
    return result
  } catch (error: any) {
    console.error(`[LLM] ${role} 调用失败:`, error)
    return { success: false, content: "", error: error.toString() }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 流式调用（直连 MiniMax/DeepSeek API，经 Rust 后端）
// 返回 taskId，前端通过 listen('llm-chunk') 接收实时内容
// ★ streamId: 工厂隔离标识，前端传入，Rust 端原样回传到 SSE 事件
// ─────────────────────────────────────────────────────────────────────────────
export async function invokeAgentStream(
  role: string,
  request: {
    system: string
    messages: Array<{ role: string; content: string }>
    temperature?: number
    maxTokens?: number
    thinking?: { type: string }  // DeepSeek thinking mode control
  },
  timeoutMs = 7_200_000,
  workspace?: string,
  streamId?: string
): Promise<string> {
  const invokeTimeout = Math.min(timeoutMs, 7_200_000)
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`invoke timeout after ${invokeTimeout}ms`)), invokeTimeout)
  )
  const invokePromise = invoke<string>("invoke_llm_stream", {
    agentWorkspace: workspace || role,
    request: {
      system: request.system,
      messages: request.messages,
      temperature: request.temperature ?? 0.7,
      max_tokens: request.maxTokens ?? 16000,
      thinking: request.thinking || undefined  // DeepSeek thinking mode control
    },
    streamId: streamId || null
  })
  return Promise.race([invokePromise, timeoutPromise])
}

// ─────────────────────────────────────────────────────────────────────────────
// 通用工具
// ─────────────────────────────────────────────────────────────────────────────

export async function readSharedFile(filename: string): Promise<string> {
  try {
    return await invoke<string>("read_shared_file", { filename })
  } catch (error: any) {
    console.error("[LLM] 读取文件失败:", error)
    return ""
  }
}

export async function writeSharedFile(filename: string, content: string): Promise<boolean> {
  try {
    await invoke("write_shared_file", { filename, content })
    return true
  } catch (error: any) {
    console.error("[LLM] 写入文件失败:", error)
    return false
  }
}

export async function listAgents(): Promise<Array<{ id: string; name: string; displayName: string; workspace: string }>> {
  try {
    return await invoke<Array<{ id: string; name: string; displayName: string; workspace: string }>>("list_agents")
  } catch (error: any) {
    console.error("[LLM] 获取Agent列表失败:", error)
    return []
  }
}

export async function getLogs(): Promise<string[]> {
  try {
    return await invoke<string[]>("get_logs")
  } catch (error: any) {
    console.error("[LLM] 获取日志失败:", error)
    return []
  }
}
