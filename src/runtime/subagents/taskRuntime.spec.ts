import { describe, expect, it } from 'vitest'
import { SubagentTaskRuntime } from './taskRuntime'
import type {
  AgentTask,
  TaskExecutionInput,
  TaskStreamClient,
  TaskStreamOutcome
} from './types'
import type { StructuredValidation } from '@/utils/structuredResultAdapter'

interface RequestPayload {
  prompt: string
}

interface ResultPayload {
  summary: string
  evidence: string
}

function task(overrides: Partial<AgentTask> = {}): AgentTask {
  return {
    taskId: 'continuity-12',
    runId: 'run-1',
    taskVersion: 1,
    bookId: 'book-1',
    batchId: 'batch-3',
    chapterIndex: 12,
    phase: 'continuity-review',
    objective: '检查连续性',
    artifactRefs: [],
    constraints: [],
    toolGrant: [],
    modelRole: 'continuity',
    createdAt: '2026-07-15T00:00:00.000Z',
    ...overrides
  }
}

function validateResult(value: unknown): StructuredValidation<ResultPayload> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, issues: [{ path: '$', message: '必须是对象' }] }
  }
  const data = value as Record<string, unknown>
  const issues = []
  if (typeof data.summary !== 'string' || !data.summary.trim()) {
    issues.push({ path: '$.summary', message: '缺少摘要' })
  }
  if (typeof data.evidence !== 'string' || !data.evidence.trim()) {
    issues.push({ path: '$.evidence', message: '缺少证据' })
  }
  return issues.length > 0
    ? { ok: false, issues }
    : { ok: true, value: value as ResultPayload }
}

function input(agentTask: AgentTask): TaskExecutionInput<RequestPayload, ResultPayload> {
  return {
    task: agentTask,
    attempts: [{ modelRole: 'continuity', kind: 'primary' }],
    buildRequest: () => ({ prompt: '检查' }),
    validate: validateResult
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(r => { resolve = r })
  return { promise, resolve }
}

describe('SubagentTaskRuntime', () => {
  it('并发任务各自持有流客户端，取消 A 不影响 B', async () => {
    const invocations: Array<ReturnType<typeof deferred<TaskStreamOutcome>> & { cancelled: boolean }> = []
    const runtime = new SubagentTaskRuntime<RequestPayload>({
      createStreamClient: () => {
        const pending = { ...deferred<TaskStreamOutcome>(), cancelled: false }
        invocations.push(pending)
        return {
          invoke: () => pending.promise,
          cancel: async () => {
            pending.cancelled = true
            pending.resolve({ success: false, content: '', error: 'cancelled' })
          }
        }
      }
    })

    const taskA = task({ taskId: 'A' })
    const taskB = task({ taskId: 'B' })
    const runningA = runtime.execute(input(taskA))
    const runningB = runtime.execute(input(taskB))

    expect(invocations).toHaveLength(2)
    await runtime.cancel(taskA.bookId, taskA.taskId)
    invocations[1].resolve({ success: true, content: JSON.stringify({ summary: 'B 完成', evidence: '第 3 段' }) })

    expect((await runningA).status).toBe('cancelled')
    expect((await runningB).status).toBe('completed')
    expect(invocations[0].cancelled).toBe(true)
    expect(invocations[1].cancelled).toBe(false)
  })

  it('新 taskVersion 会作废并取消同一任务的旧执行', async () => {
    const invocations: Array<ReturnType<typeof deferred<TaskStreamOutcome>> & { cancelled: boolean }> = []
    const runtime = new SubagentTaskRuntime<RequestPayload>({
      createStreamClient: () => {
        const pending = { ...deferred<TaskStreamOutcome>(), cancelled: false }
        invocations.push(pending)
        return {
          invoke: () => pending.promise,
          cancel: async () => {
            pending.cancelled = true
            pending.resolve({ success: true, content: JSON.stringify({ summary: '旧结果', evidence: '旧证据' }) })
          }
        }
      }
    })

    const oldRun = runtime.execute(input(task({ taskVersion: 1 })))
    const newRun = runtime.execute(input(task({ taskVersion: 2 })))
    invocations[1].resolve({ success: true, content: JSON.stringify({ summary: '新结果', evidence: '新证据' }) })

    expect((await oldRun).status).toBe('stale')
    expect((await newRun).value?.summary).toBe('新结果')
    expect(invocations[0].cancelled).toBe(true)
  })

  it('把语义错误交给下一次 repair，并在 fallback 成功时记录账本', async () => {
    const outcomes: TaskStreamOutcome[] = [
      { success: true, content: JSON.stringify({ summary: '发现问题' }) },
      { success: true, content: JSON.stringify({ summary: '发现问题', evidence: '第 8 段动机突变' }), firstTokenMs: 42 }
    ]
    const roles: string[] = []
    const contexts: string[][] = []
    const runtime = new SubagentTaskRuntime<RequestPayload>({
      createStreamClient: () => ({
        invoke: async role => {
          roles.push(role)
          return outcomes.shift()!
        },
        cancel: async () => undefined
      })
    })

    const execution = input(task())
    execution.attempts = [
      { modelRole: 'continuity', kind: 'primary' },
      { modelRole: 'minimax-m2.7', kind: 'fallback' }
    ]
    execution.buildRequest = context => {
      contexts.push(context.validationErrors)
      return { prompt: context.validationErrors.join('\n') || '初次检查' }
    }

    const result = await runtime.execute(execution)

    expect(result.status).toBe('completed')
    expect(result.attempts.map(item => item.outcome)).toEqual(['invalid-result', 'completed'])
    expect(result.attempts[0].failureKind).toBe('semantic')
    expect(contexts[1]).toContain('$.evidence: 缺少证据')
    expect(roles).toEqual(['continuity', 'minimax-m2.7'])
    expect(result.attempts[1].firstTokenMs).toBe(42)
  })

  it('全部尝试失败时返回最后一轮校验错误', async () => {
    const clients: TaskStreamClient<RequestPayload>[] = [0, 1].map(() => ({
      invoke: async () => ({ success: true, content: '{}' }),
      cancel: async () => undefined
    }))
    const runtime = new SubagentTaskRuntime<RequestPayload>({
      createStreamClient: () => clients.shift()!
    })
    const execution = input(task())
    execution.attempts.push({ modelRole: 'continuity', kind: 'repair' })

    const result = await runtime.execute(execution)

    expect(result.status).toBe('failed')
    expect(result.attempts).toHaveLength(2)
    expect(result.validationErrors).toContain('$.evidence: 缺少证据')
  })

  it('余额不足后熔断同一供应商并让后续任务直接使用备用模型', async () => {
    const roles: string[] = []
    const notices: string[] = []
    const runtime = new SubagentTaskRuntime<RequestPayload>({
      resolveProviderGroup: role => role === 'editor' ? 'minimax' : 'deepseek',
      onProviderUnavailable: event => notices.push(`${event.providerGroup}:${event.kind}`),
      createStreamClient: () => ({
        invoke: async role => {
          roles.push(role)
          return role === 'editor'
            ? { success: true, content: JSON.stringify({ summary: '备用模型完成', evidence: '核验结果' }) }
            : { success: false, content: '', error: '402: Insufficient Balance' }
        },
        cancel: async () => undefined
      })
    })
    const execution = input(task())
    execution.attempts = [
      { modelRole: 'continuity', kind: 'primary' },
      { modelRole: 'continuity', kind: 'repair' },
      { modelRole: 'editor', kind: 'fallback' }
    ]

    const first = await runtime.execute(execution)
    const second = await runtime.execute({ ...execution, task: task({ taskId: 'continuity-13' }) })

    expect(first.status).toBe('completed')
    expect(first.attempts).toHaveLength(2)
    expect(first.attempts[0]).toMatchObject({
      providerFailureKind: 'insufficient-balance',
      providerGroup: 'deepseek'
    })
    expect(second.status).toBe('completed')
    expect(second.attempts).toHaveLength(1)
    expect(second.attempts[0]).toMatchObject({ modelRole: 'editor', kind: 'fallback' })
    expect(roles).toEqual(['continuity', 'editor', 'editor'])
    expect(notices).toEqual(['deepseek:insufficient-balance'])
  })

  it('鉴权失败会熔断供应商，且无备用模型时明确报告不可用', async () => {
    const runtime = new SubagentTaskRuntime<RequestPayload>({
      resolveProviderGroup: () => 'deepseek',
      createStreamClient: () => ({
        invoke: async () => ({ success: false, content: '', error: '401 invalid_api_key' }),
        cancel: async () => undefined
      })
    })

    const first = await runtime.execute(input(task({ taskId: 'auth-1' })))
    const second = await runtime.execute(input(task({ taskId: 'auth-2' })))

    expect(first.attempts[0]).toMatchObject({ providerFailureKind: 'authentication' })
    expect(second).toMatchObject({
      status: 'failed',
      attempts: [],
      error: 'all configured providers unavailable'
    })
    expect(second.validationErrors[0]).toContain('凭据无效')
  })

  it('主供应商熔断后仍允许备用模型执行一次语义修复', async () => {
    const editorOutcomes: TaskStreamOutcome[] = [
      { success: true, content: JSON.stringify({ summary: '缺少证据' }) },
      { success: true, content: JSON.stringify({ summary: '修复完成', evidence: '正文证据' }) }
    ]
    const runtime = new SubagentTaskRuntime<RequestPayload>({
      resolveProviderGroup: role => role === 'editor' ? 'minimax' : 'deepseek',
      createStreamClient: () => ({
        invoke: async role => role === 'editor'
          ? editorOutcomes.shift()!
          : { success: false, content: '', error: '402 Insufficient Balance' },
        cancel: async () => undefined
      })
    })
    const execution = input(task({ taskId: 'fallback-repair' }))
    execution.attempts = [
      { modelRole: 'continuity', kind: 'primary' },
      { modelRole: 'continuity', kind: 'repair' },
      { modelRole: 'editor', kind: 'fallback' },
      { modelRole: 'editor', kind: 'repair' }
    ]

    const result = await runtime.execute(execution)

    expect(result.status).toBe('completed')
    expect(result.attempts.map(item => `${item.modelRole}:${item.kind}:${item.outcome}`)).toEqual([
      'continuity:primary:transport-failed',
      'editor:fallback:invalid-result',
      'editor:repair:completed'
    ])
  })

  it('备用模型先修复语法后仍保留一次语义修复机会', async () => {
    const editorOutcomes: TaskStreamOutcome[] = [
      { success: true, content: '{"summary":"结构损坏"' },
      { success: true, content: JSON.stringify({ summary: '结构已修好' }) },
      { success: true, content: JSON.stringify({ summary: '语义也修好', evidence: '正文证据' }) }
    ]
    const runtime = new SubagentTaskRuntime<RequestPayload>({
      resolveProviderGroup: role => role === 'editor' ? 'minimax' : 'deepseek',
      createStreamClient: () => ({
        invoke: async role => role === 'editor'
          ? editorOutcomes.shift()!
          : { success: false, content: '', error: '402 Insufficient Balance' },
        cancel: async () => undefined
      })
    })
    const execution = input(task({ taskId: 'syntax-then-semantic' }))
    execution.attempts = [
      { modelRole: 'continuity', kind: 'primary' },
      { modelRole: 'continuity', kind: 'retry' },
      { modelRole: 'continuity', kind: 'repair' },
      { modelRole: 'editor', kind: 'fallback' },
      { modelRole: 'editor', kind: 'retry' },
      { modelRole: 'editor', kind: 'repair' }
    ]

    const result = await runtime.execute(execution)

    expect(result.status).toBe('completed')
    expect(result.attempts.map(item => `${item.modelRole}:${item.kind}:${item.failureKind ?? item.outcome}`)).toEqual([
      'continuity:primary:transport',
      'editor:fallback:syntax',
      'editor:retry:semantic',
      'editor:repair:completed'
    ])
  })

  it('同一模型已经完成一次语义修复后不再继续修复', async () => {
    const outcomes: TaskStreamOutcome[] = [
      { success: true, content: JSON.stringify({ summary: '仍缺证据' }) },
      { success: true, content: JSON.stringify({ summary: '还是缺证据' }) }
    ]
    const runtime = new SubagentTaskRuntime<RequestPayload>({
      createStreamClient: () => ({
        invoke: async () => outcomes.shift()!,
        cancel: async () => undefined
      })
    })
    const execution = input(task({ taskId: 'semantic-cap' }))
    execution.attempts = [
      { modelRole: 'continuity', kind: 'primary' },
      { modelRole: 'continuity', kind: 'retry' },
      { modelRole: 'continuity', kind: 'repair' }
    ]

    const result = await runtime.execute(execution)

    expect(result.status).toBe('failed')
    expect(result.attempts).toHaveLength(2)
    expect(result.validationErrors).toContain('continuity 已用尽单任务的一次语义修复机会')
  })

  it('持久化每次模型原文并把可读取路径写入账本', async () => {
    const persisted: Array<{ rawRef: string; content: string }> = []
    const runtime = new SubagentTaskRuntime<RequestPayload>({
      createStreamClient: () => ({
        invoke: async () => ({
          success: true,
          content: JSON.stringify({ summary: '完成', evidence: '正文第 2 段' })
        }),
        cancel: async () => undefined
      }),
      async persistRawAttempt({ rawRef, content }) {
        persisted.push({ rawRef, content })
        return `audit/${rawRef}.txt`
      }
    })

    const result = await runtime.execute(input(task()))

    expect(result.status).toBe('completed')
    expect(persisted).toHaveLength(1)
    expect(persisted[0].content).toContain('正文第 2 段')
    expect(result.attempts[0].rawRef).toMatch(/^audit\/.+\.txt$/)
    expect(result.attempts[0].rawPersistenceError).toBeUndefined()
  })

  it('拒绝同一模型配置超过一次语义 repair', async () => {
    let clientCount = 0
    const runtime = new SubagentTaskRuntime<RequestPayload>({
      createStreamClient: () => {
        clientCount++
        return {
          invoke: async () => ({ success: true, content: '{}' }),
          cancel: async () => undefined
        }
      }
    })
    const execution = input(task())
    execution.attempts = [
      { modelRole: 'continuity', kind: 'primary' },
      { modelRole: 'continuity', kind: 'repair' },
      { modelRole: 'continuity', kind: 'repair' }
    ]

    const result = await runtime.execute(execution)

    expect(result.status).toBe('failed')
    expect(result.error).toContain('最多允许一次')
    expect(clientCount).toBe(0)
  })
})
