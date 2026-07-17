import type { TaskStreamOutcome } from './types'
import type { SubagentStreamRequest } from './vueStreamClient'

/**
 * 供应商流式响应缺失 usage 时的确定性估算兜底（MiniMax 流式不回 usage，
 * 导致 spec 18.2 要求的 token 记录恒为 0）。中文混合文本按 1.5 字符/token
 * 粗估，并以 estimated 标记与实测值区分；不发明费用单价。
 */
export function withEstimatedUsage(
  request: SubagentStreamRequest,
  outcome: TaskStreamOutcome
): TaskStreamOutcome {
  if (!outcome.success) return outcome
  if (hasTokenNumbers(outcome.usage)) return outcome
  const promptChars = (request.system?.length ?? 0)
    + request.messages.reduce((total, message) => total + message.content.length, 0)
  const completionChars = outcome.content.length
  return {
    ...outcome,
    usage: {
      ...(outcome.usage ?? {}),
      prompt_tokens: estimateTokens(promptChars),
      completion_tokens: estimateTokens(completionChars),
      estimated: true
    }
  }
}

export function estimateTokens(characters: number): number {
  return Math.max(0, Math.ceil(characters / 1.5))
}

function hasTokenNumbers(usage: Record<string, unknown> | undefined): boolean {
  if (!usage) return false
  return ['prompt_tokens', 'promptTokens', 'input_tokens', 'inputTokens',
    'completion_tokens', 'completionTokens', 'output_tokens', 'outputTokens']
    .some(key => typeof usage[key] === 'number' && Number.isFinite(usage[key] as number) && (usage[key] as number) > 0)
}
