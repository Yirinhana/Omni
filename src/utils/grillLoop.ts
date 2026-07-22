export type GrillScope = 'canon' | 'outline'

export interface GrillIssue {
  severity: string
  branch?: string
  where?: string
  problem: string
  fix?: string
}

export interface GrillAssessment {
  ok: boolean
  valid: boolean
  issues: GrillIssue[]
  error?: string
}

export interface GrillRound {
  round: number
  assessment: GrillAssessment
  highRiskCount: number
  repairSummary?: string
}

export type GrillStopReason = 'clean' | 'max-rounds' | 'critic-failed' | 'repair-failed'

export interface GrillLoopResult<T> {
  artifact: T
  converged: boolean
  exhausted: boolean
  rounds: GrillRound[]
  repairs: number
  stopReason: GrillStopReason
  unresolvedIssues: GrillIssue[]
  unresolvedHighCount: number
}

export interface GrillRepairContext {
  round: number
  issues: GrillIssue[]
  summary: string
}

export interface GrillLoopOptions<T> {
  initial: T
  maxRounds: number
  critic: (artifact: T, round: number) => Promise<GrillAssessment>
  repair: (artifact: T, context: GrillRepairContext) => Promise<T>
  onAssessment?: (round: GrillRound, maxRounds: number) => void
  onRepairStart?: (context: GrillRepairContext) => void
}

function compact(value: unknown, max = 280): string {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max)}...` : text
}

export function isHighRiskIssue(issue: GrillIssue): boolean {
  return /^(高|high|critical)$/i.test((issue.severity || '').trim())
}

export function normalizeGrillIssue(value: unknown): GrillIssue | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const problem = compact(raw.problem)
  if (!problem) return null
  return {
    severity: compact(raw.severity, 20) || '中',
    branch: compact(raw.branch, 80) || undefined,
    where: compact(raw.where, 120) || undefined,
    problem,
    fix: compact(raw.fix) || undefined
  }
}

/** Turn an Auditor JSON payload into a trustworthy assessment. */
export function parseGrillAssessment(value: unknown): GrillAssessment {
  if (!value || typeof value !== 'object') {
    return { ok: false, valid: false, issues: [], error: '拷问结果不是 JSON 对象' }
  }
  const raw = value as Record<string, unknown>
  const issues = Array.isArray(raw.issues)
    ? raw.issues.map(normalizeGrillIssue).filter((issue): issue is GrillIssue => issue !== null)
    : []
  if (raw.ok === false && issues.length === 0) {
    return { ok: false, valid: false, issues: [], error: '拷问官声明未通过，却没有给出可执行的发现项' }
  }
  return {
    ok: raw.ok === true || (raw.ok !== false && issues.length === 0),
    valid: true,
    issues
  }
}

export function buildRepairSummary(round: number, issues: readonly GrillIssue[]): string {
  const lines = issues.map((issue, index) => {
    const location = [issue.branch, issue.where].filter(Boolean).join(' / ')
    const prefix = `${index + 1}. [${issue.severity || '?'}]${location ? `[${location}]` : ''}`
    return `${prefix} ${issue.problem}${issue.fix ? `；建议：${issue.fix}` : ''}`
  })
  return `【第 ${round} 轮拷问后的修订说明】\n${lines.join('\n')}\n请逐条修补后输出完整工件；不得只解释、不修稿，也不得改变未被指出的已定死结局与谜底。`
}

function executionIssue(problem: string, fix: string): GrillIssue {
  return { severity: '高', branch: '拷问执行', where: '质量门', problem: compact(problem), fix }
}

export async function runGrillLoop<T>(options: GrillLoopOptions<T>): Promise<GrillLoopResult<T>> {
  const maxRounds = Math.max(1, Math.floor(options.maxRounds))
  const rounds: GrillRound[] = []
  let artifact = options.initial
  let repairs = 0

  for (let round = 1; round <= maxRounds; round++) {
    let assessment: GrillAssessment
    try {
      assessment = await options.critic(artifact, round)
    } catch (error) {
      assessment = {
        ok: false,
        valid: false,
        issues: [],
        error: error instanceof Error ? error.message : String(error)
      }
    }

    const record: GrillRound = {
      round,
      assessment,
      highRiskCount: assessment.issues.filter(isHighRiskIssue).length
    }
    rounds.push(record)
    options.onAssessment?.(record, maxRounds)

    if (assessment.valid && assessment.ok && assessment.issues.length === 0) {
      return {
        artifact,
        converged: true,
        exhausted: false,
        rounds,
        repairs,
        stopReason: 'clean',
        unresolvedIssues: [],
        unresolvedHighCount: 0
      }
    }

    if (round === maxRounds) {
      const unresolvedIssues = assessment.valid
        ? assessment.issues
        : [executionIssue(assessment.error || '拷问官连续未产出可验证结果', '检查模型调用与输出格式后重新运行质量门')]
      return {
        artifact,
        converged: false,
        exhausted: true,
        rounds,
        repairs,
        stopReason: assessment.valid ? 'max-rounds' : 'critic-failed',
        unresolvedIssues,
        unresolvedHighCount: unresolvedIssues.filter(isHighRiskIssue).length
      }
    }

    // A failed critic has no actionable findings for the builder. Retry the critic
    // against the unchanged artifact instead of asking the builder to repair blind.
    if (!assessment.valid) continue

    const summary = buildRepairSummary(round, assessment.issues)
    record.repairSummary = summary
    const context: GrillRepairContext = { round, issues: assessment.issues, summary }
    options.onRepairStart?.(context)
    try {
      artifact = await options.repair(artifact, context)
      repairs += 1
    } catch (error) {
      const failure = executionIssue(
        `第 ${round} 轮构建者修订失败：${error instanceof Error ? error.message : String(error)}`,
        '保留当前工件并停靠，修复构建调用后重新发起修订'
      )
      const unresolvedIssues = [...assessment.issues, failure]
      return {
        artifact,
        converged: false,
        exhausted: false,
        rounds,
        repairs,
        stopReason: 'repair-failed',
        unresolvedIssues,
        unresolvedHighCount: unresolvedIssues.filter(isHighRiskIssue).length
      }
    }
  }

  throw new Error('unreachable grill loop state')
}
