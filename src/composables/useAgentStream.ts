/**
 * useAgentStream — 流式调用 MiniMax/DeepSeek API（经 Rust 后端），结果实时追加到 contentRef
 *
 * ★ 直连 API 架构：
 *   前端 → Tauri invoke → Rust → LLM API (SSE) → Tauri emit → 前端
 *   不再经过 Gateway/Agent 端口，无需 session 管理、Agent 重启等逻辑
 *
 * ★ 工厂隔离：每个 useAgentStream 实例有自己的 streamId，事件按 streamId 过滤
 * ★ 超时策略：活动检测 — 只要有输出（思考或正文），不计超时；
 *   只在输出停滞（空闲）超过阈值时才触发超时。保留绝对最大时长防止死连接。
 */
import { ref } from 'vue'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { invokeAgentStream } from '@/api/llm'
import { cancelLlmStream, type LlmToolCall } from '@/api/ipc'
import { useProjectStore } from '@/stores/project'
import { useFactoryConfigStore, type FactoryRoleKey } from '@/stores/factoryConfig'

export interface AgentStreamResult {
  success: boolean
  content: string
  usage?: Record<string, unknown>
  error?: string
  partial?: boolean
  finishReason?: string
  firstTokenMs?: number
  /** 原生 function calling：聚合完成的工具调用（arguments 为完整 JSON 字符串） */
  toolCalls?: LlmToolCall[]
  /** 供应商不支持 tools，本次已去掉 tools 降级重试——调用方据此把历史也降级为拍平模式 */
  toolsDropped?: boolean
}

// ★★★ 过滤 thinking 内容 — 白名单方式 ★★★
export function filterThinkingContent(text: string): string {
  if (!text) return text

  // 策略1：尝试解析为 MiniMax 结构化 JSON 数组
  const trimmed = text.trimStart()
  if (trimmed.startsWith('[{') && trimmed.includes('"type"') && trimmed.includes('"text"')) {
    try {
      const blocks = JSON.parse(trimmed)
      if (Array.isArray(blocks)) {
        const textBlocks = blocks
          .filter((b: any) => b && b.type === 'text' && typeof b.text === 'string')
          .map((b: any) => b.text)
        if (textBlocks.length > 0) {
          return textBlocks.join('').trim()
        }
        if (blocks.length > 0) return ''
      }
    } catch {
      // JSON 解析失败，继续走纯文本处理
    }
  }

  // 策略2：纯文本模式 — 只剥离明确的标签
  let filtered = text
    .replace(/<think[\s\S]*?<\/think>/gi, '')
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
    .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, '')
    .replace(/```(?:thinking|reasoning)[\s\S]*?```/gi, '')

  // 2b. 流式过程中 <think 可能未闭合：只在末尾时截断
  const thinkStart = filtered.indexOf('<think')
  if (thinkStart !== -1 && filtered.indexOf('</think', thinkStart) === -1) {
    const after = filtered.substring(thinkStart + 5).trim()
    if (after.length === 0) {
      filtered = filtered.substring(0, thinkStart)
    }
  }

  // 3. 剥离 markdown 代码块包裹（```json ... ```）
  const trimmed2 = filtered.trimStart()
  if (trimmed2.startsWith('```')) {
    filtered = filtered.replace(/^```(?:json)?\s*/, '').replace(/\s*```\s*$/, '')
  }

  return filtered.trim()
}

/** 生成唯一 streamId */
function generateStreamId(): string {
  return `stream-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`
}

export function useAgentStream() {
  const content = ref('')
  const reasoning = ref('')  // 思考过程（reasoning_content 累积，展示用，不进正文）
  const isStreaming = ref(false)
  const error = ref<string | null>(null)
  const currentTaskId = ref<string | null>(null)
  const currentStreamId = ref<string | null>(null)

  let unlistenChunk: UnlistenFn | null = null
  let unlistenDone: UnlistenFn | null = null
  let unlistenError: UnlistenFn | null = null
  let unlistenReasoning: UnlistenFn | null = null
  let idleHandle: ReturnType<typeof setTimeout> | null = null
  let maxTotalHandle: ReturnType<typeof setTimeout> | null = null
  let resolveHandle: ((result: AgentStreamResult) => void) | null = null
  let invocationVersion = 0
  let explicitlyCancelled = false
  let attemptStartedMs = 0
  let firstSignalMs: number | null = null
  let streamedContent = ''

  // ★ 超时参数
  const IDLE_TIMEOUT_MS = 600_000   // 10分钟无任何输出（chunk/reasoning）→ 判定超时
  const MAX_TOTAL_MS = 7_200_000    // 2小时绝对最大时长（防死连接）

  function isOurEvent(payload: { taskId?: string; streamId?: string }): boolean {
    // ★ 工厂隔离：优先按 streamId 过滤，回退到 taskId
    if (currentStreamId.value && payload.streamId) {
      return payload.streamId === currentStreamId.value
    }
    // Fallback: 按 taskId 匹配
    if (currentTaskId.value && payload.taskId) {
      return payload.taskId === currentTaskId.value
    }
    return false
  }

  const MAX_RETRIES = 3

  /** 重置空闲计时器 — 每次收到任何输出时调用 */
  function resetIdleTimer() {
    if (idleHandle) clearTimeout(idleHandle)
    idleHandle = setTimeout(() => {
      console.warn(`[useAgentStream] idle timeout after ${IDLE_TIMEOUT_MS}ms (no output)`)
      const partial = content.value
      cleanup(`stream idle timeout after ${IDLE_TIMEOUT_MS / 1000}s (${partial.length} chars received)`)
      isStreaming.value = false
    }, IDLE_TIMEOUT_MS)
  }

  async function invokeStream(
    role: string,
    request: {
      system: string
      messages: Array<{ role: string; content: string; tool_calls?: unknown[]; tool_call_id?: string }>
      temperature?: number
      maxTokens?: number
      thinking?: { type: string }  // DeepSeek thinking mode control
      tools?: unknown[]  // OpenAI 兼容 function calling（原样透传）
    },
    timeoutMs?: number,  // ★ 不再使用固定总超时，仅作为绝对最大时长（默认2小时）
    workspace?: string,
    maxRetries = MAX_RETRIES
  ): Promise<AgentStreamResult> {
    explicitlyCancelled = false
    let lastResult: AgentStreamResult = { success: false, content: '', error: 'no attempt made' }
    const retryLimit = Math.max(1, Math.floor(maxRetries))
    let toolsDropped = false

    for (let attempt = 1; attempt <= retryLimit; attempt++) {
      // ★ tools 降级：provider 报不支持 function calling 后，后续 attempt 去掉 tools 重试
      const effectiveRequest = toolsDropped ? { ...request, tools: undefined } : request
      const result = await _invokeStreamOnce(role, effectiveRequest, timeoutMs, workspace)
      if (explicitlyCancelled) return { success: false, content: result.content, error: 'cancelled by user' }
      if (result.success) return toolsDropped ? { ...result, toolsDropped: true } : result

      if (!toolsDropped && effectiveRequest.tools?.length &&
          /tool_calls|tools|function.*not.*support|unknown.*field|Invalid.*param/i.test(result.error || '')) {
        toolsDropped = true
        console.warn(`[useAgentStream] provider 不支持 tools（${result.error}），后续 attempt 去掉 tools 降级重试`)
        if (attempt < retryLimit) continue
      }

      // ★ 保留已生成的最长内容（防止重试清零）
      if (result.content.length > lastResult.content.length) {
        lastResult = result
      } else {
        lastResult = { ...lastResult, error: result.error }
      }

      const errMsg = result.error || ''
      const isRetryable = /abort|timeout|ECONNRESET|EPIPE|stream truncated|idle timeout|流.*中断/i.test(errMsg)

      if (isRetryable && attempt < retryLimit) {
        console.warn(`[useAgentStream] attempt ${attempt}/${retryLimit} failed (${errMsg}), retrying in 2s...`)
        await new Promise(r => setTimeout(r, 2000))
        if (explicitlyCancelled) return { success: false, content: lastResult.content, error: 'cancelled by user' }
        continue
      }

      // Non-retryable error or max retries reached
      return lastResult
    }

    return lastResult
  }

  async function _invokeStreamOnce(
    role: string,
    request: {
      system: string
      messages: Array<{ role: string; content: string; tool_calls?: unknown[]; tool_call_id?: string }>
      temperature?: number
      maxTokens?: number
      thinking?: { type: string }  // DeepSeek thinking mode control
      tools?: unknown[]  // OpenAI 兼容 function calling（原样透传）
    },
    timeoutMs?: number,
    workspace?: string
  ): Promise<AgentStreamResult> {
    cleanup()
    attemptStartedMs = Date.now()
    firstSignalMs = null
    const attemptVersion = invocationVersion

    const absoluteMaxMs = timeoutMs || MAX_TOTAL_MS

    // 重置状态
    content.value = ''
    streamedContent = ''
    reasoning.value = ''
    error.value = null
    isStreaming.value = true
    currentTaskId.value = null
    const streamId = generateStreamId()
    currentStreamId.value = streamId

    // ★ 绝对最大时长（防死连接）
    maxTotalHandle = setTimeout(() => {
      console.warn(`[useAgentStream] absolute max timeout after ${absoluteMaxMs}ms`)
      const partial = content.value
      cleanup(`absolute max timeout after ${absoluteMaxMs / 1000}s (${partial.length} chars received)`)
      isStreaming.value = false
    }, absoluteMaxMs)

    return new Promise(async (resolve) => {
      resolveHandle = resolve
      resetIdleTimer()

      // 注册事件监听 — 按 streamId 过滤（工厂隔离）
      unlistenChunk = await listen<{ taskId: string; streamId?: string; content: string; fullContent?: string }>(
        'llm-chunk',
        (event) => {
          if (isOurEvent(event.payload)) {
            markFirstSignal()
            resetIdleTimer()
            // 常规流只跨 IPC 传 delta，避免大输出每个 token 都重发全文造成 O(n²)。
            // fullContent 仅用于断线续传/兼容旧后端，出现时视为权威替换。
            streamedContent = typeof event.payload.fullContent === 'string'
              ? event.payload.fullContent
              : streamedContent + (event.payload.content || '')
            content.value = streamedContent
          }
        }
      )
      unlistenDone = await listen<{ taskId: string; streamId?: string; content: string; partial?: boolean; error?: string; usage?: any; finishReason?: string; toolCalls?: LlmToolCall[] }>(
        'llm-done',
        (event) => {
          if (isOurEvent(event.payload)) {
            markFirstSignal()
            const filteredContent = filterThinkingContent(event.payload.content)
            streamedContent = filteredContent
            content.value = filteredContent
            isStreaming.value = false
            if (maxTotalHandle) clearTimeout(maxTotalHandle)
            if (idleHandle) clearTimeout(idleHandle)
            // ★ 全局 token 统计（附带角色配置的模型名，供分模型定价；store 未就绪不拖累统计）
            try {
              const projectStore = useProjectStore()
              let roleModel: string | undefined
              try { roleModel = useFactoryConfigStore().config.roles[role as FactoryRoleKey]?.model } catch { /* pinia 未就绪 */ }
              if (event.payload.usage) projectStore.addApiUsage({ ...event.payload.usage, model: roleModel })
            } catch (e) {
              console.warn('[useAgentStream] 统计 usage 失败:', e)
            }
            if (resolveHandle) {
              if (event.payload.partial) {
                resolveHandle({ success: false, content: filteredContent, usage: event.payload.usage, error: event.payload.error || `stream truncated (${filteredContent.length} chars)`, partial: true, finishReason: event.payload.finishReason, firstTokenMs: currentFirstTokenMs(), toolCalls: event.payload.toolCalls })
              } else {
                resolveHandle({ success: true, content: filteredContent, usage: event.payload.usage, finishReason: event.payload.finishReason, firstTokenMs: currentFirstTokenMs(), toolCalls: event.payload.toolCalls })
              }
              resolveHandle = null
            }
          }
        }
      )
      unlistenError = await listen<{ taskId: string; streamId?: string; error: string }>(
        'llm-error',
        (event) => {
          if (isOurEvent(event.payload)) {
            error.value = event.payload.error
            isStreaming.value = false
            if (maxTotalHandle) clearTimeout(maxTotalHandle)
            if (idleHandle) clearTimeout(idleHandle)
            if (resolveHandle) {
              resolveHandle({ success: false, content: content.value, error: event.payload.error })
              resolveHandle = null
            }
          }
        }
      )
      // ★ 监听 reasoning 心跳，重置空闲计时器
      unlistenReasoning = await listen<{ taskId: string; streamId?: string; content?: string; fullReasoning?: string }>(
        'llm-reasoning',
        (event) => {
          if (isOurEvent(event.payload)) {
            markFirstSignal()
            resetIdleTimer()
            if (typeof event.payload.fullReasoning === 'string') {
              reasoning.value = event.payload.fullReasoning
            } else if (event.payload.content) {
              reasoning.value += event.payload.content
            }
          }
        }
      )

      if (attemptVersion !== invocationVersion) {
        unlistenChunk?.()
        unlistenDone?.()
        unlistenError?.()
        unlistenReasoning?.()
        resolve({ success: false, content: content.value, error: 'cancelled by user' })
        return
      }

      // 监听就绪后才发起 invoke
      let taskId: string
      try {
        taskId = await invokeAgentStream(role, request, absoluteMaxMs, workspace, streamId)
      } catch (e: any) {
        error.value = e.toString()
        isStreaming.value = false
        clearTimeout(maxTotalHandle!)
        if (idleHandle) clearTimeout(idleHandle)
        resolve({ success: false, content: '', error: e.toString() })
        return
      }

      if (attemptVersion !== invocationVersion) {
        try { await cancelLlmStream(streamId) } catch { /* 已在本地取消 */ }
        resolve({ success: false, content: content.value, error: 'cancelled by user' })
        return
      }
      currentTaskId.value = taskId
    })
  }

  function markFirstSignal() {
    if (firstSignalMs === null) firstSignalMs = Date.now()
  }

  function currentFirstTokenMs(): number | undefined {
    if (firstSignalMs === null || attemptStartedMs <= 0) return undefined
    return Math.max(0, firstSignalMs - attemptStartedMs)
  }

  function cleanup(reason = 'cleaned up', cancelBackend = true) {
    invocationVersion += 1
    const streamId = currentStreamId.value
    if (cancelBackend && streamId) void cancelLlmStream(streamId).catch(() => undefined)
    if (maxTotalHandle) { clearTimeout(maxTotalHandle); maxTotalHandle = null }
    if (idleHandle) { clearTimeout(idleHandle); idleHandle = null }
    unlistenChunk?.()
    unlistenDone?.()
    unlistenError?.()
    unlistenReasoning?.()
    unlistenChunk = null
    unlistenDone = null
    unlistenError = null
    unlistenReasoning = null
    if (resolveHandle) {
      resolveHandle({ success: false, content: content.value, error: reason, firstTokenMs: currentFirstTokenMs() })
      resolveHandle = null
    }
  }

  async function cancel() {
    explicitlyCancelled = true
    const streamId = currentStreamId.value
    cleanup('cancelled by user', false)
    if (streamId) {
      try { await cancelLlmStream(streamId) } catch { /* 本地已结束即可 */ }
    }
    error.value = null
    isStreaming.value = false
    currentTaskId.value = null
    attemptStartedMs = 0
    firstSignalMs = null
    currentStreamId.value = null
  }

  function reset() {
    explicitlyCancelled = true
    cleanup()
    content.value = ''
    streamedContent = ''
    error.value = null
    isStreaming.value = false
    currentTaskId.value = null
    currentStreamId.value = null
    attemptStartedMs = 0
    firstSignalMs = null
  }

  return { content, reasoning, isStreaming, error, invokeStream, cleanup, cancel, reset, currentTaskId, currentStreamId }
}
