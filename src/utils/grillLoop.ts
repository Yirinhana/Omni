export type GrillScope = 'canon' | 'outline'

export interface GrillIssue {
  severity: string
  branch?: string
  where?: string
  problem: string
  fix?: string
}

export type AuthorDecisionCategory = 'world-rule' | 'core-motivation' | 'major-branch' | 'setting-conflict'

export interface AuthorDecisionOption {
  readonly label: string
  readonly tradeoff: string
}

/** 只供作者确认的重大取舍；推荐项必须已经体现在当前工件里。 */
export interface AuthorDecision {
  readonly id: string
  readonly category: AuthorDecisionCategory
  readonly question: string
  readonly options: readonly AuthorDecisionOption[]
  readonly recommendedOption: string
  readonly reason: string
}

export interface GrillAssessment {
  ok: boolean
  valid: boolean
  issues: GrillIssue[]
  authorDecisions?: AuthorDecision[]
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
  authorDecisions: AuthorDecision[]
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
  /** 拷问官无效输出的重试预算（不占修订轮次），默认 2 */
  maxCriticRetries?: number
}

function compact(value: unknown, max = 280): string {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max)}...` : text
}

const DECISION_CATEGORIES: Record<string, AuthorDecisionCategory> = {
  'world-rule': 'world-rule', '世界观底层逻辑': 'world-rule',
  'core-motivation': 'core-motivation', '角色核心动机': 'core-motivation',
  'major-branch': 'major-branch', '剧情重大分支': 'major-branch',
  'setting-conflict': 'setting-conflict', '设定矛盾取舍': 'setting-conflict'
}

const PLATFORM_TUNING_RE = /平台|市场|番茄|感情线节奏|爽虐|打脸频率|打脸|钩子设计|留存|追读|章尾钩子/i

function decisionId(category: AuthorDecisionCategory, question: string): string {
  const text = `${category}:${question}`
  let hash = 2166136261
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return `decision-${(hash >>> 0).toString(16).padStart(8, '0')}`
}

/** 白名单收口：平台调性由构建者自决，不允许借 authorDecisions 上抛给作者。 */
export function normalizeAuthorDecision(value: unknown): AuthorDecision | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const category = DECISION_CATEGORIES[compact(raw.category, 40)]
  const question = compact(raw.question)
  const recommendedOption = compact(raw.recommendedOption, 120)
  const reason = compact(raw.reason)
  if (!category || !question || !recommendedOption || !reason) return null
  const options = Array.isArray(raw.options)
    ? raw.options.map(option => {
      if (!option || typeof option !== 'object') return null
      const item = option as Record<string, unknown>
      const label = compact(item.label, 120)
      const tradeoff = compact(item.tradeoff)
      return label && tradeoff ? { label, tradeoff } : null
    }).filter((option): option is AuthorDecisionOption => option !== null)
    : []
  const uniqueOptions = options.filter((option, index) => options.findIndex(item => item.label === option.label) === index)
  if (uniqueOptions.length < 2 || uniqueOptions.length > 3) return null
  if (!uniqueOptions.some(option => option.label === recommendedOption)) return null
  const allText = [question, recommendedOption, reason, ...uniqueOptions.flatMap(option => [option.label, option.tradeoff])].join(' ')
  if (PLATFORM_TUNING_RE.test(allText)) return null
  return { id: decisionId(category, question), category, question, options: uniqueOptions, recommendedOption, reason }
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
  const authorDecisions = Array.isArray(raw.authorDecisions)
    ? raw.authorDecisions.map(normalizeAuthorDecision).filter((decision): decision is AuthorDecision => decision !== null)
    : []
  if (raw.ok === false && issues.length === 0) {
    return { ok: false, valid: false, issues: [], authorDecisions, error: '拷问官声明未通过，却没有给出可执行的发现项' }
  }
  return {
    ok: raw.ok === true || (raw.ok !== false && issues.length === 0),
    valid: true,
    issues,
    authorDecisions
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

/** 构建者修订调用的重试次数（v46：canon 修订=整份重新生成，一次截断就把闭环判死）。 */
const REPAIR_ATTEMPTS = 2
/** 拷问官无效输出的重试预算，不占修订轮次（v47：3 轮里 2 轮废在无效复核上，一次修订都没跑）。 */
const DEFAULT_CRITIC_RETRIES = 2

export async function runGrillLoop<T>(options: GrillLoopOptions<T>): Promise<GrillLoopResult<T>> {
  const maxRounds = Math.max(1, Math.floor(options.maxRounds))
  const maxCriticRetries = options.maxCriticRetries ?? DEFAULT_CRITIC_RETRIES
  const rounds: GrillRound[] = []
  let artifact = options.initial
  // v48 实测 findingsByRound=[13, 8, 12]：第二轮修订把问题从 8 改成 12，循环却照单全收。
  // 与明暗线返工"无条件采纳"是同一类 bug——留住迄今最干净的一稿，别让修订越修越糟。
  let bestArtifact = options.initial
  let bestIssues: GrillIssue[] | null = null
  let repairs = 0
  let authorDecisions: AuthorDecision[] = []
  let criticRetries = 0
  // 轮次只在"拿到有效复核"时推进——无效复核走独立重试预算，不许吃掉修订机会
  let round = 0

  while (round < maxRounds) {
    const attemptRound = round + 1
    let assessment: GrillAssessment
    try {
      assessment = await options.critic(artifact, attemptRound)
    } catch (error) {
      assessment = {
        ok: false,
        valid: false,
        issues: [],
        authorDecisions: [],
        error: error instanceof Error ? error.message : String(error)
      }
    }

    if (assessment.valid) authorDecisions = [...(assessment.authorDecisions || [])]

    const record: GrillRound = {
      round: attemptRound,
      assessment,
      highRiskCount: assessment.issues.filter(isHighRiskIssue).length
    }
    rounds.push(record)
    options.onAssessment?.(record, maxRounds)

    // 无效复核对构建者没有可执行发现，重试复核而不是让它盲修；也不推进轮次。
    if (!assessment.valid) {
      criticRetries++
      if (criticRetries <= maxCriticRetries) continue
      const unresolvedIssues = [executionIssue(
        assessment.error || '拷问官连续未产出可验证结果',
        '检查模型调用与输出格式后重新运行质量门'
      )]
      return {
        artifact,
        converged: false,
        exhausted: true,
        rounds,
        repairs,
        stopReason: 'critic-failed',
        unresolvedIssues,
        unresolvedHighCount: unresolvedIssues.filter(isHighRiskIssue).length,
        authorDecisions
      }
    }

    round++

    // 本轮复核针对的是当前 artifact。持平时沿用较新的一稿——修订确实推进了，
    // 只是又发现了别的问题；只有**变糟**（发现变多）才回退到上一稿。
    if (bestIssues === null || assessment.issues.length <= bestIssues.length) {
      bestArtifact = artifact
      bestIssues = assessment.issues
    }

    if (assessment.ok && assessment.issues.length === 0) {
      return {
        artifact,
        converged: true,
        exhausted: false,
        rounds,
        repairs,
        stopReason: 'clean',
        unresolvedIssues: [],
        unresolvedHighCount: 0,
        authorDecisions
      }
    }

    // 末轮是终验轮：只复核不再修订（保持既有语义）。
    // 交回迄今最干净的一稿，而不是最后一稿——修订可能越修越糟（v48 实测）。
    if (round === maxRounds) {
      const unresolvedIssues = bestIssues ?? assessment.issues
      return {
        artifact: bestArtifact,
        converged: false,
        exhausted: true,
        rounds,
        repairs,
        stopReason: 'max-rounds',
        unresolvedIssues,
        unresolvedHighCount: unresolvedIssues.filter(isHighRiskIssue).length,
        authorDecisions
      }
    }

    const summary = buildRepairSummary(round, assessment.issues)
    record.repairSummary = summary
    const context: GrillRepairContext = { round, issues: assessment.issues, summary }
    options.onRepairStart?.(context)
    // 修订带重试：canon 的"修订"其实是整份重新生成，截断/解析失败是常态而非绝症
    // （v46 实测：第 1 轮修订因"核心层输出被截断 17574 字"直接把整个闭环判死，repairs=0）
    let repairError: unknown = null
    let repaired = false
    for (let attempt = 1; attempt <= REPAIR_ATTEMPTS; attempt++) {
      try {
        artifact = await options.repair(artifact, context)
        repairs += 1
        // 工件已变化，上一稿的作者取舍可能失效；只信下一轮有效复核重新给出的列表。
        authorDecisions = []
        repaired = true
        break
      } catch (error) {
        repairError = error
      }
    }
    if (!repaired) {
      const failure = executionIssue(
        `第 ${round} 轮构建者修订失败（已重试 ${REPAIR_ATTEMPTS} 次）：${repairError instanceof Error ? repairError.message : String(repairError)}`,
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
        unresolvedHighCount: unresolvedIssues.filter(isHighRiskIssue).length,
        authorDecisions
      }
    }
  }

  throw new Error('unreachable grill loop state')
}
