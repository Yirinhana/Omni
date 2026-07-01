import type { AgentResponse } from '@/types'
import {
  invokeLlm,
  invokeLlmStream,
  readSharedFile as ipcReadSharedFile,
  writeSharedFile as ipcWriteSharedFile,
  listAgents as ipcListAgents,
  getLogs as ipcGetLogs,
  type AgentInfo,
  type LlmMessage,
  type LlmUsage
} from '@/api/ipc'

// ─────────────────────────────────────────────────────────────────────────────
// 非流式调用（直连 MiniMax/DeepSeek API，经 Rust 后端）
// ─────────────────────────────────────────────────────────────────────────────

export interface InvokeAgentRequest {
  system: string
  messages: Array<{ role: string; content: string }>
  temperature?: number
  maxTokens?: number
}

function normalizeUsage(u: LlmUsage | undefined): AgentResponse['usage'] {
  if (!u) return undefined
  return {
    promptTokens: u.prompt_tokens ?? 0,
    completionTokens: u.completion_tokens ?? 0,
    totalTokens: u.total_tokens ?? 0
  }
}

export async function invokeAgent(role: string, request: InvokeAgentRequest): Promise<AgentResponse> {
  try {
    const result = await invokeLlm(role, {
      system: request.system,
      messages: request.messages as LlmMessage[],
      temperature: request.temperature ?? 0.7,
      max_tokens: request.maxTokens ?? 2000
    })
    return {
      success: result.success,
      content: result.content,
      error: result.error,
      usage: normalizeUsage(result.usage)
    }
  } catch (error) {
    console.error(`[LLM] ${role} 调用失败:`, error)
    return { success: false, content: '', error: String(error) }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 流式调用（直连 MiniMax/DeepSeek API，经 Rust 后端）
// 返回 taskId，前端通过 listen('llm-chunk') 接收实时内容
// ★ streamId: 工厂隔离标识，前端传入，Rust 端原样回传到 SSE 事件
// ─────────────────────────────────────────────────────────────────────────────

export interface InvokeAgentStreamRequest extends InvokeAgentRequest {
  thinking?: { type: string }
}

export async function invokeAgentStream(
  role: string,
  request: InvokeAgentStreamRequest,
  timeoutMs = 7_200_000,
  workspace?: string,
  streamId?: string
): Promise<string> {
  const invokeTimeout = Math.min(timeoutMs, 7_200_000)
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`invoke timeout after ${invokeTimeout}ms`)), invokeTimeout)
  )
  const invokePromise = invokeLlmStream(workspace || role, {
    system: request.system,
    messages: request.messages as LlmMessage[],
    temperature: request.temperature ?? 0.7,
    max_tokens: request.maxTokens ?? 16000,
    thinking: request.thinking || undefined
  }, streamId ?? null)
  return Promise.race([invokePromise, timeoutPromise])
}

// ─────────────────────────────────────────────────────────────────────────────
// 通用工具（保留兼容签名，实现委托给 ipc.ts）
// ─────────────────────────────────────────────────────────────────────────────

export async function readSharedFile(filename: string): Promise<string> {
  try {
    return await ipcReadSharedFile(filename)
  } catch (error) {
    console.error('[LLM] 读取文件失败:', error)
    return ''
  }
}

export async function writeSharedFile(filename: string, content: string): Promise<boolean> {
  try {
    await ipcWriteSharedFile(filename, content)
    return true
  } catch (error) {
    console.error('[LLM] 写入文件失败:', error)
    return false
  }
}

export async function listAgents(): Promise<AgentInfo[]> {
  try {
    return await ipcListAgents()
  } catch (error) {
    console.error('[LLM] 获取Agent列表失败:', error)
    return []
  }
}

export async function getLogs(): Promise<string[]> {
  try {
    return await ipcGetLogs()
  } catch (error) {
    console.error('[LLM] 获取日志失败:', error)
    return []
  }
}
