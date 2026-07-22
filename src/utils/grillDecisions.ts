import type { AuthorDecision } from './grillLoop'

export type DecisionResolutionMode = 'recommended' | 'user-edited' | 'auto-recommended'

export interface DecisionResolution {
  readonly mode: DecisionResolutionMode
  readonly at: string
}

export interface DecisionGateLike {
  readonly authorDecisions?: readonly AuthorDecision[]
  readonly decisionResolution?: DecisionResolution
  readonly artifactFingerprint?: string
}

export interface DecisionResolutionResult {
  ok: boolean
  resolution?: DecisionResolution
  error?: string
}

const CATEGORY_LABELS: Record<AuthorDecision['category'], string> = {
  'world-rule': '世界底层逻辑',
  'core-motivation': '核心动机',
  'major-branch': '重大剧情分支',
  'setting-conflict': '设定冲突'
}

export function fingerprintDecisionArtifact(value: unknown): string {
  const text = JSON.stringify(value ?? null)
  let hash = 2166136261
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function hasPendingAuthorDecisions(report: DecisionGateLike | null | undefined): boolean {
  return Boolean(report?.authorDecisions?.length && !report.decisionResolution)
}

export function resolveDecisionGate(
  report: DecisionGateLike | null | undefined,
  mode: DecisionResolutionMode,
  currentArtifactFingerprint?: string,
  at = new Date().toISOString()
): DecisionResolutionResult {
  if (!report?.authorDecisions?.length) return { ok: false, error: '当前质量门没有待决问题' }
  if (report.decisionResolution) return { ok: false, error: '这批待决问题已经处理过了' }
  if (mode === 'user-edited') {
    if (!report.artifactFingerprint || !currentArtifactFingerprint) {
      return { ok: false, error: '缺少工件指纹，无法确认自定义修改已经落地' }
    }
    if (report.artifactFingerprint === currentArtifactFingerprint) {
      return { ok: false, error: '还没有检测到 canon/卷纲发生变化，请先完成修改' }
    }
  }
  return { ok: true, resolution: { mode, at } }
}

export function formatAuthorDecisionGate(decisions: readonly AuthorDecision[]): string {
  if (!decisions.length) return ''
  const rows = decisions.map((decision, index) => {
    const options = decision.options.map(option =>
      `   - ${option.label === decision.recommendedOption ? '【暂定推荐】' : ''}${option.label}：${option.tradeoff}`
    ).join('\n')
    return `${index + 1}. [${CATEGORY_LABELS[decision.category]}] ${decision.question}\n${options}\n   顾问判断：${decision.reason}`
  })
  return `【需要你定夺的 ${decisions.length} 项根本取舍】\n${rows.join('\n')}\n暂定推荐已经写进当前工件；采纳即确认当前稿，选择修改则必须先让工件真正发生变化。`
}
