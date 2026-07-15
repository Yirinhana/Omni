import { adaptStructuredResult, type StructuredFailureKind } from '@/utils/structuredResultAdapter'
import type {
  AgentTask,
  TaskAttemptLedger,
  TaskExecutionInput,
  TaskExecutionResult,
  TaskRequestContext,
  TaskStreamClient,
  TaskStreamClientFactory
} from './types'

interface ActiveTask<TRequest> {
  identity: symbol
  state: 'active' | 'cancelled' | 'superseded'
  client?: TaskStreamClient<TRequest>
}

export interface SubagentTaskRuntimeOptions<TRequest> {
  createStreamClient: TaskStreamClientFactory<TRequest>
  now?: () => number
  createAttemptId?: (task: AgentTask, attemptIndex: number) => string
  persistRawAttempt?: (input: {
    task: AgentTask
    attemptId: string
    rawRef: string
    content: string
  }) => Promise<string | void>
}

export class SubagentTaskRuntime<TRequest> {
  private readonly active = new Map<string, ActiveTask<TRequest>>()
  private readonly now: () => number
  private readonly createAttemptId: (task: AgentTask, attemptIndex: number) => string

  constructor(private readonly options: SubagentTaskRuntimeOptions<TRequest>) {
    this.now = options.now ?? Date.now
    this.createAttemptId = options.createAttemptId ?? ((task, index) => (
      `${task.runId}-${task.taskId}-v${task.taskVersion}-a${index + 1}`
    ))
  }

  async execute<TResult>(input: TaskExecutionInput<TRequest, TResult>): Promise<TaskExecutionResult<TResult>> {
    const { task } = input
    const key = taskKey(task.bookId, task.taskId)
    const previous = this.active.get(key)
    if (previous) {
      previous.state = 'superseded'
      void previous.client?.cancel().catch(() => undefined)
    }

    const active: ActiveTask<TRequest> = { identity: Symbol(key), state: 'active' }
    this.active.set(key, active)
    const attempts: TaskAttemptLedger[] = []
    let previousRaw: string | undefined
    let previousFailureKind: StructuredFailureKind | 'transport' | undefined
    let validationErrors: string[] = []

    try {
      if (input.attempts.length === 0) {
        return failureResult(task, attempts, ['任务没有可执行的模型尝试'], 'no attempts configured')
      }
      const planError = validateAttemptPlans(input.attempts)
      if (planError) return failureResult(task, attempts, [planError], planError)

      for (let index = 0; index < input.attempts.length; index++) {
        const invalidState = this.invalidStateResult<TResult>(task, key, active, attempts, validationErrors)
        if (invalidState) return invalidState

        const plan = input.attempts[index]
        const attemptId = this.createAttemptId(task, index)
        const startedMs = this.now()
        let rawRef = `${task.bookId}/${task.runId}/${task.taskId}/${attemptId}`
        const requestContext: TaskRequestContext = {
          attemptId,
          attemptIndex: index,
          plan,
          previousRaw,
          previousFailureKind,
          validationErrors: [...validationErrors]
        }
        const client = this.options.createStreamClient()
        active.client = client

        let outcome
        try {
          const request = input.buildRequest(requestContext)
          outcome = await client.invoke(plan.modelRole, request)
        } catch (error) {
          outcome = { success: false, content: '', error: String(error) }
        }

        const finishedMs = this.now()
        let rawPersistenceError: string | undefined
        if (this.options.persistRawAttempt) {
          try {
            rawRef = await this.options.persistRawAttempt({
              task,
              attemptId,
              rawRef,
              content: outcome.content
            }) ?? rawRef
          } catch (error) {
            rawPersistenceError = String(error)
          }
        }
        const invalidAfterInvoke = this.invalidStateResult<TResult>(task, key, active, attempts, validationErrors)
        if (invalidAfterInvoke) {
          attempts.push({
            attemptId,
            modelRole: plan.modelRole,
            kind: plan.kind,
            startedAt: toIso(startedMs),
            finishedAt: toIso(finishedMs),
            durationMs: Math.max(0, finishedMs - startedMs),
            outcome: invalidAfterInvoke.status === 'cancelled' ? 'cancelled' : 'stale',
            validationErrors: [],
            repairCount: 0,
            retryCount: index,
            rawRef,
            rawPersistenceError
          })
          return { ...invalidAfterInvoke, attempts }
        }

        if (!outcome.success) {
          previousRaw = outcome.content
          previousFailureKind = 'transport'
          validationErrors = [outcome.error || '模型调用失败']
          attempts.push({
            attemptId,
            modelRole: plan.modelRole,
            kind: plan.kind,
            startedAt: toIso(startedMs),
            finishedAt: toIso(finishedMs),
            durationMs: Math.max(0, finishedMs - startedMs),
            firstTokenMs: outcome.firstTokenMs,
            outcome: 'transport-failed',
            failureKind: 'transport',
            validationErrors: [...validationErrors],
            repairCount: 0,
            retryCount: index,
            error: outcome.error,
            usage: outcome.usage,
            rawRef,
            rawPersistenceError
          })
          continue
        }

        const adapted = adaptStructuredResult(outcome.content, input.validate, {
          rawRef,
          retryCount: index,
          fallbackUsed: plan.kind === 'fallback' ? plan.modelRole : undefined,
          finishReason: outcome.finishReason,
          partial: outcome.partial
        })

        if (!adapted.ok) {
          previousRaw = outcome.content
          previousFailureKind = adapted.failureKind
          validationErrors = [...adapted.validationErrors]
          attempts.push({
            attemptId,
            modelRole: plan.modelRole,
            kind: plan.kind,
            startedAt: toIso(startedMs),
            finishedAt: toIso(finishedMs),
            durationMs: Math.max(0, finishedMs - startedMs),
            firstTokenMs: outcome.firstTokenMs,
            outcome: 'invalid-result',
            failureKind: adapted.failureKind,
            validationErrors: [...adapted.validationErrors],
            repairCount: adapted.repairCount,
            retryCount: index,
            usage: outcome.usage,
            rawRef,
            rawPersistenceError
          })
          continue
        }

        attempts.push({
          attemptId,
          modelRole: plan.modelRole,
          kind: plan.kind,
          startedAt: toIso(startedMs),
          finishedAt: toIso(finishedMs),
          durationMs: Math.max(0, finishedMs - startedMs),
          firstTokenMs: outcome.firstTokenMs,
          outcome: 'completed',
          validationErrors: [],
          repairCount: adapted.repairCount,
          retryCount: index,
          usage: outcome.usage,
          rawRef,
          rawPersistenceError
        })
        return { task, status: 'completed', value: adapted.value, attempts, validationErrors: [] }
      }

      return failureResult(task, attempts, validationErrors, 'all attempts failed')
    } finally {
      if (this.active.get(key)?.identity === active.identity) this.active.delete(key)
    }
  }

  async cancel(bookId: string, taskId: string): Promise<boolean> {
    const active = this.active.get(taskKey(bookId, taskId))
    if (!active) return false
    active.state = 'cancelled'
    await active.client?.cancel().catch(() => undefined)
    return true
  }

  isRunning(bookId: string, taskId: string): boolean {
    return this.active.get(taskKey(bookId, taskId))?.state === 'active'
  }

  private invalidStateResult<TResult>(
    task: AgentTask,
    key: string,
    active: ActiveTask<TRequest>,
    attempts: TaskAttemptLedger[],
    validationErrors: string[]
  ): TaskExecutionResult<TResult> | null {
    const current = this.active.get(key)
    if (active.state === 'cancelled') {
      return { task, status: 'cancelled', attempts, validationErrors, error: 'task cancelled' }
    }
    if (active.state === 'superseded' || current?.identity !== active.identity) {
      return { task, status: 'stale', attempts, validationErrors, error: 'task superseded by a newer run or version' }
    }
    return null
  }
}

function taskKey(bookId: string, taskId: string): string {
  return `${bookId}:${taskId}`
}

function toIso(timestamp: number): string {
  return new Date(timestamp).toISOString()
}

function failureResult<TResult>(
  task: AgentTask,
  attempts: TaskAttemptLedger[],
  validationErrors: string[],
  error: string
): TaskExecutionResult<TResult> {
  return { task, status: 'failed', attempts, validationErrors, error }
}

function validateAttemptPlans(attempts: TaskExecutionInput<unknown, unknown>['attempts']): string | null {
  const repairCount = attempts.filter(attempt => attempt.kind === 'repair').length
  if (repairCount > 1) return '单任务最多允许一次语义修复尝试'
  return null
}
