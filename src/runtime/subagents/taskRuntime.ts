import { adaptStructuredResult, type StructuredFailureKind } from '@/utils/structuredResultAdapter'
import type {
  AgentTask,
  TaskAttemptLedger,
  TaskExecutionInput,
  TaskExecutionResult,
  ProviderFailureKind,
  ProviderUnavailableEvent,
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
  resolveProviderGroup?: (modelRole: string) => string
  onProviderUnavailable?: (event: ProviderUnavailableEvent) => void
}

export class SubagentTaskRuntime<TRequest> {
  private readonly active = new Map<string, ActiveTask<TRequest>>()
  private readonly now: () => number
  private readonly createAttemptId: (task: AgentTask, attemptIndex: number) => string
  private readonly unavailableProviders = new Map<string, ProviderUnavailableEvent>()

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
    const semanticRepairModels = new Set<string>()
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
        const providerGroup = this.options.resolveProviderGroup?.(plan.modelRole) ?? plan.modelRole
        const unavailable = this.unavailableProviders.get(providerGroup)
        if (unavailable) {
          previousFailureKind = 'transport'
          validationErrors = [providerUnavailableMessage(unavailable)]
          continue
        }
        const isFollowUpAttempt = plan.kind === 'repair' || plan.kind === 'retry'
        if (isFollowUpAttempt && previousFailureKind === 'semantic') {
          if (semanticRepairModels.has(plan.modelRole)) {
            validationErrors = [
              ...validationErrors,
              `${plan.modelRole} 已用尽单任务的一次语义修复机会`
            ]
            continue
          }
          semanticRepairModels.add(plan.modelRole)
        }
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
          const error = outcome.error || '模型调用失败'
          const providerFailureKind = classifyProviderFailure(error)
          if (providerFailureKind && !this.unavailableProviders.has(providerGroup)) {
            const event: ProviderUnavailableEvent = {
              providerGroup,
              modelRole: plan.modelRole,
              kind: providerFailureKind,
              error,
              detectedAt: toIso(finishedMs)
            }
            this.unavailableProviders.set(providerGroup, event)
            this.options.onProviderUnavailable?.(event)
          }
          previousRaw = outcome.content
          previousFailureKind = 'transport'
          validationErrors = [error]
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
            error,
            providerFailureKind,
            providerGroup: providerFailureKind ? providerGroup : undefined,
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

      const allProvidersUnavailable = attempts.length === 0 && validationErrors.length > 0
      return failureResult(
        task,
        attempts,
        validationErrors,
        allProvidersUnavailable ? 'all configured providers unavailable' : 'all attempts failed'
      )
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

export function classifyProviderFailure(error: string): ProviderFailureKind | undefined {
  const normalized = error.toLowerCase()
  if (
    /(^|\D)402(\D|$)/.test(normalized)
    || /insufficient[ _-]?(balance|credit|fund)/.test(normalized)
    || normalized.includes('余额不足')
    || normalized.includes('账户余额')
    || normalized.includes('额度不足')
  ) return 'insufficient-balance'
  if (
    /(^|\D)401(\D|$)/.test(normalized)
    || normalized.includes('invalid api key')
    || normalized.includes('invalid_api_key')
    || normalized.includes('unauthorized')
    || normalized.includes('鉴权失败')
  ) return 'authentication'
  return undefined
}

function providerUnavailableMessage(event: ProviderUnavailableEvent): string {
  const reason = event.kind === 'insufficient-balance' ? '余额不足' : '凭据无效'
  return `${event.providerGroup} 已因${reason}停用，本次运行改用可用备用模型`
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
  const repairCounts = new Map<string, number>()
  for (const attempt of attempts) {
    if (attempt.kind !== 'repair') continue
    const count = (repairCounts.get(attempt.modelRole) ?? 0) + 1
    repairCounts.set(attempt.modelRole, count)
    if (count > 1) return '单任务内每个模型最多允许一次语义修复尝试'
  }
  return null
}
