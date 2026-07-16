import type {
  StructuredFailureKind,
  StructuredValidationIssue,
  StructuredValidator
} from '@/utils/structuredResultAdapter'

export interface AgentTask {
  taskId: string
  runId: string
  taskVersion: number
  bookId: string
  batchId: string
  chapterIndex?: number
  phase: string
  objective: string
  artifactRefs: string[]
  constraints: string[]
  toolGrant: string[]
  modelRole: string
  createdAt: string
}

export interface TaskAttemptPlan {
  modelRole: string
  kind: 'primary' | 'repair' | 'retry' | 'fallback'
}

export type ProviderFailureKind = 'insufficient-balance' | 'authentication'

export interface ProviderUnavailableEvent {
  providerGroup: string
  modelRole: string
  kind: ProviderFailureKind
  error: string
  detectedAt: string
}

export interface TaskStreamOutcome {
  success: boolean
  content: string
  usage?: Record<string, unknown>
  error?: string
  partial?: boolean
  finishReason?: string
  firstTokenMs?: number
}

export interface TaskStreamClient<TRequest> {
  invoke(modelRole: string, request: TRequest): Promise<TaskStreamOutcome>
  cancel(): Promise<void>
}

export type TaskStreamClientFactory<TRequest> = () => TaskStreamClient<TRequest>

export interface TaskRequestContext {
  attemptId: string
  attemptIndex: number
  plan: TaskAttemptPlan
  previousRaw?: string
  previousFailureKind?: StructuredFailureKind | 'transport'
  validationErrors: string[]
}

export interface TaskExecutionInput<TRequest, TResult> {
  task: AgentTask
  attempts: TaskAttemptPlan[]
  buildRequest(context: TaskRequestContext): TRequest
  validate: StructuredValidator<TResult>
}

export interface TaskAttemptLedger {
  attemptId: string
  modelRole: string
  kind: TaskAttemptPlan['kind']
  startedAt: string
  finishedAt: string
  durationMs: number
  firstTokenMs?: number
  outcome: 'completed' | 'transport-failed' | 'invalid-result' | 'cancelled' | 'stale'
  failureKind?: StructuredFailureKind | 'transport'
  validationErrors: string[]
  repairCount: number
  retryCount: number
  error?: string
  providerFailureKind?: ProviderFailureKind
  providerGroup?: string
  usage?: Record<string, unknown>
  rawRef: string
  rawPersistenceError?: string
}

export interface TaskExecutionResult<TResult> {
  task: AgentTask
  status: 'completed' | 'failed' | 'cancelled' | 'stale'
  value?: TResult
  attempts: TaskAttemptLedger[]
  validationErrors: string[]
  error?: string
}

export function validationFailure(...issues: StructuredValidationIssue[]) {
  return { ok: false as const, issues }
}
