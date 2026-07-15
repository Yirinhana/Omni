import { describe, expect, it } from 'vitest'
import type { TaskExecutionResult } from '@/runtime/subagents/types'
import { telemetryFromTaskResult } from './spikeMetrics'

describe('telemetryFromTaskResult', () => {
  it('从任务账本汇总首轮成功、修复、fallback 与多供应商 usage 字段', () => {
    const result: TaskExecutionResult<{ ok: true }> = {
      task: {
        taskId: 'audit-1',
        runId: 'run-1',
        taskVersion: 1,
        bookId: 'book-1',
        batchId: 'batch-1',
        phase: 'audit',
        objective: '审查',
        artifactRefs: [],
        constraints: [],
        toolGrant: [],
        modelRole: 'auditor',
        createdAt: '2026-07-15T00:00:00.000Z'
      },
      status: 'completed',
      value: { ok: true },
      validationErrors: [],
      attempts: [
        {
          attemptId: 'a1', modelRole: 'auditor', kind: 'primary',
          startedAt: '', finishedAt: '', durationMs: 1, outcome: 'invalid-result',
          failureKind: 'semantic', validationErrors: ['缺证据'], repairCount: 1, retryCount: 0,
          usage: { prompt_tokens: 10, completion_tokens: 4 }, rawRef: 'r1'
        },
        {
          attemptId: 'a2', modelRole: 'minimax-m2.7', kind: 'fallback',
          startedAt: '', finishedAt: '', durationMs: 1, outcome: 'completed',
          firstTokenMs: 120,
          validationErrors: [], repairCount: 0, retryCount: 1,
          usage: { inputTokens: 12, outputTokens: 6 }, rawRef: 'r2'
        }
      ]
    }

    expect(telemetryFromTaskResult(result, 0.12)).toEqual({
      attemptCount: 2,
      structuredTaskCount: 1,
      firstPassSuccessCount: 0,
      syntaxRepairCount: 1,
      semanticRetryCount: 1,
      fallbackCount: 1,
      inputTokens: 22,
      outputTokens: 10,
      firstTokenMs: 120,
      costCny: 0.12
    })
  })
})
