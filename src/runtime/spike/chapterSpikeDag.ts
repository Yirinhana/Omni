export interface SpikeStageTelemetry {
  attemptCount?: number
  structuredTaskCount?: number
  firstPassSuccessCount?: number
  syntaxRepairCount?: number
  semanticRetryCount?: number
  fallbackCount?: number
  inputTokens?: number
  outputTokens?: number
  costCny?: number
  firstTokenMs?: number
}

export interface SpikeStageOutput<T = unknown> {
  artifact: T
  telemetry?: SpikeStageTelemetry
}

export interface SpikeStageContext {
  get<T = unknown>(stageId: string): T
  has(stageId: string): boolean
}

export interface ChapterDagNode {
  id: string
  label: string
  dependencies: string[]
  run(context: SpikeStageContext): Promise<SpikeStageOutput>
}

export interface SpikeStageRecord extends SpikeStageTelemetry {
  id: string
  label: string
  dependencies: string[]
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped'
  queuedAt?: string
  startedAt?: string
  finishedAt?: string
  queueMs?: number
  durationMs?: number
  criticalPathMs?: number
  error?: string
}

export interface ChapterDagTotals extends Required<Omit<SpikeStageTelemetry, 'firstTokenMs'>> {
  stages: number
  completedStages: number
  failedStages: number
  skippedStages: number
  totalDurationMs: number
  criticalPathMs: number
}

export interface ChapterDagReport {
  status: 'completed' | 'failed'
  stages: SpikeStageRecord[]
  artifacts: Record<string, unknown>
  totals: ChapterDagTotals
}

export interface ExecuteChapterDagOptions {
  maxConcurrency?: number
  now?: () => number
  onStageChange?: (record: SpikeStageRecord) => void
}

export async function executeChapterDag(
  nodes: ChapterDagNode[],
  options: ExecuteChapterDagOptions = {}
): Promise<ChapterDagReport> {
  const topological = validateDag(nodes)
  const maxConcurrency = Math.max(1, Math.floor(options.maxConcurrency ?? 4))
  const now = options.now ?? Date.now
  const startedAt = now()
  const nodeById = new Map(nodes.map(node => [node.id, node]))
  const recordById = new Map<string, SpikeStageRecord>()
  const artifacts = new Map<string, unknown>()
  const pending = new Set(nodes.map(node => node.id))
  const readyAt = new Map<string, number>()
  const running = new Map<string, Promise<{ id: string; output?: SpikeStageOutput; error?: unknown }>>()

  for (const node of nodes) {
    recordById.set(node.id, {
      id: node.id,
      label: node.label,
      dependencies: [...node.dependencies],
      status: 'pending'
    })
  }

  const context: SpikeStageContext = {
    get<T>(stageId: string): T {
      if (!artifacts.has(stageId)) throw new Error(`missing stage artifact: ${stageId}`)
      return artifacts.get(stageId) as T
    },
    has(stageId: string): boolean {
      return artifacts.has(stageId)
    }
  }

  while (pending.size > 0 || running.size > 0) {
    let changed = false

    for (const id of [...pending]) {
      const node = nodeById.get(id)!
      const dependencyRecords = node.dependencies.map(dependency => recordById.get(dependency)!)
      if (dependencyRecords.some(record => record.status === 'failed' || record.status === 'skipped')) {
        pending.delete(id)
        const record = recordById.get(id)!
        record.status = 'skipped'
        record.error = 'dependency failed or was skipped'
        options.onStageChange?.({ ...record })
        changed = true
        continue
      }
      if (dependencyRecords.every(record => record.status === 'completed') && !readyAt.has(id)) {
        readyAt.set(id, now())
        changed = true
      }
    }

    for (const id of [...pending]) {
      if (running.size >= maxConcurrency) break
      const queuedMs = readyAt.get(id)
      if (queuedMs === undefined) continue
      const node = nodeById.get(id)!
      const record = recordById.get(id)!
      const stageStarted = now()
      pending.delete(id)
      record.status = 'running'
      record.queuedAt = toIso(queuedMs)
      record.startedAt = toIso(stageStarted)
      record.queueMs = Math.max(0, stageStarted - queuedMs)
      options.onStageChange?.({ ...record })

      const execution = Promise.resolve()
        .then(() => node.run(context))
        .then(output => ({ id, output }), error => ({ id, error }))
      running.set(id, execution)
      changed = true
    }

    if (running.size === 0) {
      if (!changed && pending.size > 0) throw new Error('chapter DAG stalled')
      continue
    }

    const settled = await Promise.race(running.values())
    running.delete(settled.id)
    const record = recordById.get(settled.id)!
    const finished = now()
    record.finishedAt = toIso(finished)
    record.durationMs = Math.max(0, finished - Date.parse(record.startedAt!))

    if (settled.error !== undefined) {
      record.status = 'failed'
      record.error = String(settled.error)
    } else {
      record.status = 'completed'
      artifacts.set(settled.id, settled.output!.artifact)
      Object.assign(record, settled.output!.telemetry ?? {})
    }
    options.onStageChange?.({ ...record })
  }

  const criticalById = new Map<string, number>()
  for (const id of topological) {
    const record = recordById.get(id)!
    if (record.status !== 'completed') continue
    const parentCritical = Math.max(0, ...record.dependencies.map(dependency => criticalById.get(dependency) ?? 0))
    const critical = parentCritical + (record.durationMs ?? 0)
    record.criticalPathMs = critical
    criticalById.set(id, critical)
  }

  const finishedAt = now()
  const stages = nodes.map(node => recordById.get(node.id)!)
  return {
    status: stages.some(stage => stage.status === 'failed' || stage.status === 'skipped') ? 'failed' : 'completed',
    stages,
    artifacts: Object.fromEntries(artifacts),
    totals: aggregateTotals(stages, Math.max(0, finishedAt - startedAt), criticalById)
  }
}

export interface ChapterSpikeWorkers {
  brief: ChapterDagNode['run']
  preflight: ChapterDagNode['run']
  briefRevision: ChapterDagNode['run']
  preflightRecheck: ChapterDagNode['run']
  preflightArbitration: ChapterDagNode['run']
  briefFinalRevision: ChapterDagNode['run']
  preflightFinalRecheck: ChapterDagNode['run']
  preflightFinalArbitration: ChapterDagNode['run']
  preflightTerminalRevision: ChapterDagNode['run']
  preflightGate: ChapterDagNode['run']
  role: (roleId: string, context: SpikeStageContext) => Promise<SpikeStageOutput>
  draft: ChapterDagNode['run']
  mechanical: ChapterDagNode['run']
  edit: ChapterDagNode['run']
  continuity: ChapterDagNode['run']
  supervision: ChapterDagNode['run']
  reader: ChapterDagNode['run']
  grounding: ChapterDagNode['run']
  groundingReconcile: ChapterDagNode['run']
  mergeReviews: ChapterDagNode['run']
  reviewDecisionVerification: ChapterDagNode['run']
  reviewDecisionReconciliation: ChapterDagNode['run']
  revision: ChapterDagNode['run']
  revisionMechanical: ChapterDagNode['run']
  revisionVerification: ChapterDagNode['run']
  revisionComplianceRepair: ChapterDagNode['run']
  finalMechanical: ChapterDagNode['run']
  finalContinuity: ChapterDagNode['run']
  finalSupervision: ChapterDagNode['run']
  finalReader: ChapterDagNode['run']
  finalGrounding: ChapterDagNode['run']
  finalGroundingReconcile: ChapterDagNode['run']
  finalMergeReviews: ChapterDagNode['run']
  finalDecisionVerification: ChapterDagNode['run']
  finalDecisionReconciliation: ChapterDagNode['run']
  secondRevision: ChapterDagNode['run']
  secondRevisionMechanical: ChapterDagNode['run']
  secondRevisionVerification: ChapterDagNode['run']
  secondRevisionComplianceRepair: ChapterDagNode['run']
  lastMechanical: ChapterDagNode['run']
  lastContinuity: ChapterDagNode['run']
  lastSupervision: ChapterDagNode['run']
  lastReader: ChapterDagNode['run']
  lastGrounding: ChapterDagNode['run']
  lastGroundingReconcile: ChapterDagNode['run']
  lastMergeReviews: ChapterDagNode['run']
  terminalRevision: ChapterDagNode['run']
  terminalMechanical: ChapterDagNode['run']
  terminalStyleRepair: ChapterDagNode['run']
  terminalVerification: ChapterDagNode['run']
  terminalGrounding: ChapterDagNode['run']
  terminalGroundingReconcile: ChapterDagNode['run']
  terminalClaimRepair: ChapterDagNode['run']
  terminalClaimRecheck: ChapterDagNode['run']
  qualityGate: ChapterDagNode['run']
  commit: ChapterDagNode['run']
}

export function createChapterSpikeDag(roleIds: string[], workers: ChapterSpikeWorkers): ChapterDagNode[] {
  const uniqueRoles = [...new Set(roleIds)]
  for (const roleId of uniqueRoles) {
    if (!/^[A-Za-z0-9_-]+$/.test(roleId)) throw new Error(`unsafe role id: ${roleId}`)
  }
  const roleStageIds = uniqueRoles.map(roleId => `role-${roleId}`)
  return [
    node('brief', '谋篇师形成 ChapterBrief', [], workers.brief),
    node('preflight', '序监写前全局预检', ['brief'], workers.preflight),
    node('brief-revision', '谋篇师按预检纠偏', ['preflight'], workers.briefRevision),
    node('preflight-recheck', '序监写前复检', ['brief-revision'], workers.preflightRecheck),
    node('preflight-arbitration', '砚秋写前仲裁', ['preflight-recheck'], workers.preflightArbitration),
    node('brief-final-revision', '谋篇师按仲裁最终纠偏', ['preflight-arbitration'], workers.briefFinalRevision),
    node('preflight-final-recheck', '序监写前最终复检', ['brief-final-revision'], workers.preflightFinalRecheck),
    node('preflight-final-arbitration', '砚秋写前最终仲裁', ['preflight-final-recheck'], workers.preflightFinalArbitration),
    node('preflight-terminal-revision', '终末执行砚秋写前仲裁', ['preflight-final-arbitration'], workers.preflightTerminalRevision),
    node('preflight-gate', '写前确定性门禁', ['preflight-terminal-revision'], workers.preflightGate),
    ...uniqueRoles.map((roleId, index) => node(
      roleStageIds[index],
      `角色推演：${roleId}`,
      ['preflight-gate'],
      context => workers.role(roleId, context)
    )),
    node('draft', '史官初稿', roleStageIds.length > 0 ? roleStageIds : ['preflight-gate'], workers.draft),
    node('mechanical', '程序机械检查', ['draft'], workers.mechanical),
    node('edit', '校书语言与节奏修订', ['mechanical'], workers.edit),
    node('continuity', '序监连续性审查', ['edit'], workers.continuity),
    node('supervision', '监制全局验收', ['edit'], workers.supervision),
    node('reader', '试读官读者体验审查', ['edit'], workers.reader),
    node('grounding', '凭证官事实来源审查', ['edit'], workers.grounding),
    node('grounding-reconcile', '程序对账：凭证结果', ['grounding'], workers.groundingReconcile),
    node('review-merge', '砚秋汇合审查', ['continuity', 'supervision', 'reader', 'grounding-reconcile'], workers.mergeReviews),
    node('review-decision-verification', '独立核验首轮裁决', ['review-merge'], workers.reviewDecisionVerification),
    node('review-decision-reconciliation', '砚秋重议首轮裁决', ['review-decision-verification'], workers.reviewDecisionReconciliation),
    node('revision', '定向返修', ['review-decision-reconciliation'], workers.revision),
    node('revision-mechanical', '首轮返修即时机械复检', ['revision'], workers.revisionMechanical),
    node('revision-verification', '返修指令合规核验', ['revision-mechanical'], workers.revisionVerification),
    node('revision-compliance-repair', '同轮返修合规补修', ['revision-verification'], workers.revisionComplianceRepair),
    node('final-mechanical', '返修后机械复检', ['revision-compliance-repair'], workers.finalMechanical),
    node('final-continuity', '返修后序监复核', ['final-mechanical'], workers.finalContinuity),
    node('final-supervision', '返修后监制复核', ['final-mechanical'], workers.finalSupervision),
    node('final-reader', '返修后试读复核', ['final-mechanical'], workers.finalReader),
    node('final-grounding', '返修后凭证复核', ['final-mechanical'], workers.finalGrounding),
    node('final-grounding-reconcile', '返修后程序对账', ['final-grounding'], workers.finalGroundingReconcile),
    node('final-merge', '砚秋第二轮裁决', ['final-continuity', 'final-supervision', 'final-reader', 'final-grounding-reconcile'], workers.finalMergeReviews),
    node('final-decision-verification', '独立核验第二轮裁决', ['final-merge'], workers.finalDecisionVerification),
    node('final-decision-reconciliation', '砚秋重议第二轮裁决', ['final-decision-verification'], workers.finalDecisionReconciliation),
    node('second-revision', '第二次有限返修', ['final-decision-reconciliation'], workers.secondRevision),
    node('second-revision-mechanical', '末轮返修即时机械复检', ['second-revision'], workers.secondRevisionMechanical),
    node('second-revision-verification', '末轮返修指令合规核验', ['second-revision-mechanical'], workers.secondRevisionVerification),
    node('second-revision-compliance-repair', '末轮同轮合规补修', ['second-revision-verification'], workers.secondRevisionComplianceRepair),
    node('last-mechanical', '末轮机械复检', ['second-revision-compliance-repair'], workers.lastMechanical),
    node('last-continuity', '末轮序监复核', ['last-mechanical'], workers.lastContinuity),
    node('last-supervision', '末轮监制复核', ['last-mechanical'], workers.lastSupervision),
    node('last-reader', '末轮试读复核', ['last-mechanical'], workers.lastReader),
    node('last-grounding', '末轮凭证复核', ['last-mechanical'], workers.lastGrounding),
    node('last-grounding-reconcile', '末轮程序对账', ['last-grounding'], workers.lastGroundingReconcile),
    node('last-merge', '砚秋最终门禁', ['last-continuity', 'last-supervision', 'last-reader', 'last-grounding-reconcile'], workers.lastMergeReviews),
    node('terminal-revision', '终末执行砚秋末轮裁决', ['last-merge'], workers.terminalRevision),
    node('terminal-mechanical', '终末机械复检', ['terminal-revision'], workers.terminalMechanical),
    node('terminal-style-repair', '终末硬闸句式清污', ['terminal-mechanical'], workers.terminalStyleRepair),
    node('terminal-verification', '终末返修合规核验', ['terminal-style-repair'], workers.terminalVerification),
    node('terminal-grounding', '终末凭证复核', ['terminal-verification'], workers.terminalGrounding),
    node('terminal-grounding-reconcile', '终末程序对账', ['terminal-grounding'], workers.terminalGroundingReconcile),
    node('terminal-claim-repair', '终末对账清污', ['terminal-grounding-reconcile'], workers.terminalClaimRepair),
    node('terminal-claim-recheck', '终末对账清污复检', ['terminal-claim-repair'], workers.terminalClaimRecheck),
    node('quality-gate', '末轮确定性质量门禁', ['terminal-claim-recheck'], workers.qualityGate),
    node('commit', '实验章节提交', ['quality-gate'], workers.commit)
  ]
}

function node(
  id: string,
  label: string,
  dependencies: string[],
  run: ChapterDagNode['run']
): ChapterDagNode {
  return { id, label, dependencies, run }
}

function validateDag(nodes: ChapterDagNode[]): string[] {
  const ids = new Set<string>()
  for (const node of nodes) {
    if (!node.id.trim()) throw new Error('chapter DAG contains an empty stage id')
    if (ids.has(node.id)) throw new Error(`duplicate chapter DAG stage: ${node.id}`)
    ids.add(node.id)
  }
  for (const node of nodes) {
    for (const dependency of node.dependencies) {
      if (!ids.has(dependency)) throw new Error(`missing chapter DAG dependency: ${node.id} -> ${dependency}`)
    }
  }

  const visiting = new Set<string>()
  const visited = new Set<string>()
  const order: string[] = []
  const byId = new Map(nodes.map(node => [node.id, node]))
  const visit = (id: string) => {
    if (visited.has(id)) return
    if (visiting.has(id)) throw new Error(`chapter DAG cycle detected at ${id}`)
    visiting.add(id)
    for (const dependency of byId.get(id)!.dependencies) visit(dependency)
    visiting.delete(id)
    visited.add(id)
    order.push(id)
  }
  for (const node of nodes) visit(node.id)
  return order
}

function aggregateTotals(
  stages: SpikeStageRecord[],
  totalDurationMs: number,
  criticalById: Map<string, number>
): ChapterDagTotals {
  const sum = (key: keyof SpikeStageTelemetry) => stages.reduce((total, stage) => {
    const value = stage[key]
    return total + (typeof value === 'number' ? value : 0)
  }, 0)
  return {
    stages: stages.length,
    completedStages: stages.filter(stage => stage.status === 'completed').length,
    failedStages: stages.filter(stage => stage.status === 'failed').length,
    skippedStages: stages.filter(stage => stage.status === 'skipped').length,
    attemptCount: sum('attemptCount'),
    structuredTaskCount: sum('structuredTaskCount'),
    firstPassSuccessCount: sum('firstPassSuccessCount'),
    syntaxRepairCount: sum('syntaxRepairCount'),
    semanticRetryCount: sum('semanticRetryCount'),
    fallbackCount: sum('fallbackCount'),
    inputTokens: sum('inputTokens'),
    outputTokens: sum('outputTokens'),
    costCny: sum('costCny'),
    totalDurationMs,
    criticalPathMs: Math.max(0, ...criticalById.values())
  }
}

function toIso(timestamp: number): string {
  return new Date(timestamp).toISOString()
}
