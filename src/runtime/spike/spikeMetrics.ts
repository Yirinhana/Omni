import type { TaskExecutionResult } from '@/runtime/subagents/types'
import type { SpikeStageTelemetry } from './chapterSpikeDag'

export function telemetryFromTaskResult<TResult>(
  result: TaskExecutionResult<TResult>,
  costCny = 0
): SpikeStageTelemetry {
  const attempts = result.attempts
  const firstTokenMs = firstDefined(attempts.map(attempt => attempt.firstTokenMs))
  return {
    attemptCount: attempts.length,
    structuredTaskCount: 1,
    firstPassSuccessCount: attempts[0]?.outcome === 'completed' ? 1 : 0,
    syntaxRepairCount: attempts.some(attempt => (
      attempt.failureKind === 'syntax' || attempt.repairCount > 0
    )) ? 1 : 0,
    semanticRetryCount: attempts.some(attempt => attempt.failureKind === 'semantic') ? 1 : 0,
    fallbackCount: attempts.filter(attempt => attempt.kind === 'fallback').length,
    inputTokens: attempts.reduce((total, attempt) => total + usageNumber(attempt.usage, 'input'), 0),
    outputTokens: attempts.reduce((total, attempt) => total + usageNumber(attempt.usage, 'output'), 0),
    ...(firstTokenMs === undefined ? {} : { firstTokenMs }),
    costCny
  }
}

function firstDefined(values: Array<number | undefined>): number | undefined {
  return values.find(value => typeof value === 'number' && Number.isFinite(value))
}

function usageNumber(usage: Record<string, unknown> | undefined, direction: 'input' | 'output'): number {
  if (!usage) return 0
  const keys = direction === 'input'
    ? ['prompt_tokens', 'promptTokens', 'input_tokens', 'inputTokens']
    : ['completion_tokens', 'completionTokens', 'output_tokens', 'outputTokens']
  for (const key of keys) {
    const value = usage[key]
    if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, value)
  }
  return 0
}
