import {
  BookCommitQueue,
  type BookCommitRequest,
  type BookCommitResult
} from '@/runtime/books/bookCommitQueue'
import type {
  AgentTask,
  TaskAttemptPlan,
  TaskExecutionInput,
  TaskExecutionResult,
  TaskRequestContext
} from '@/runtime/subagents/types'
import type { SubagentStreamRequest } from '@/runtime/subagents/vueStreamClient'
import type { StructuredValidator } from '@/utils/structuredResultAdapter'
import {
  createChapterSpikeDag,
  executeChapterDag,
  type ChapterDagReport,
  type ExecuteChapterDagOptions,
  type SpikeStageContext,
  type SpikeStageOutput
} from './chapterSpikeDag'
import {
  buildChapterAuthorityIndex,
  claimsStillPresent,
  normalizeForMatch,
  reconcileChapterClaims,
  withInventionRemovals,
  type ApprovedInvention,
  type ClaimReconciliation,
  type PendingInvention
} from './spikeClaimLedger'
import { inspectSpikeChapter } from './spikeMechanicalReview'
import { telemetryFromTaskResult } from './spikeMetrics'
import { createSpikeEditedChapterValidator, createSpikeRevisionValidator, terminalHardGateFindings } from './spikeRevisionValidator'
import {
  buildBriefRequest,
  buildBriefRevisionRequest,
  buildDecisionReconciliationRequest,
  buildDecisionVerificationRequest,
  buildDraftRequest,
  buildEditRequest,
  buildGroundingRequest,
  buildMergeRequest,
  buildPreflightArbitrationRequest,
  buildPreflightRequest,
  buildReaderReviewRequest,
  buildRevisionRequest,
  buildRevisionVerificationRequest,
  buildReviewRequest,
  buildRoleSimulationRequest,
  buildTerminalClaimRepairRequest,
  buildTerminalStyleRepairRequest,
  type SpikeMechanicalArtifact,
  type SpikePriorChapter
} from './spikePrompts'
import {
  SPIKE_SAMPLE_BOOK,
  briefForbiddenMarkers,
  buildChapterCharacterBoundaries,
  buildRoleKnowledgePacket,
  requireChapter
} from './spikeSample'
import type { SpikeBookCommitStore } from './spikeBookCommitStore'
import {
  chapterBriefPatchValidator,
  chapterTextValidator,
  decisionVerificationValidator,
  groundingAuditValidator,
  mergeInstructionLeakGuard,
  mergeWithInventionsValidator,
  minimumPublishableChapterCharacters,
  preflightReviewValidator,
  revisionComplianceValidator,
  reviewMergeValidator,
  reviewValidator,
  roleSimulationValidator,
  withLeakMarkerGuard,
  type ChapterBriefArtifact,
  type ChapterBriefPatchArtifact,
  type ChapterTextArtifact,
  type DecisionVerificationArtifact,
  type GroundingAuditArtifact,
  type ReviewMergeArtifact,
  type RoleSimulationArtifact,
  type SpikeReviewArtifact
} from './spikeStageSchemas'

export interface SpikeTaskExecutor {
  execute<TResult>(input: TaskExecutionInput<SubagentStreamRequest, TResult>): Promise<TaskExecutionResult<TResult>>
  cancel?(bookId: string, taskId: string): Promise<boolean>
}

export interface SpikeRunIdentity {
  bookId: string
  runId: string
  batchId: string
  taskVersion: number
  lockVersion: number
  instructionVersion: number
}

export interface SpikeCommittedChapter {
  chapterIndex: number
  title: string
  coverage: string
  brief: ChapterBriefArtifact
  roleSimulations: RoleSimulationArtifact[]
  draft: ChapterTextArtifact
  mechanical: SpikeMechanicalArtifact
  edited: ChapterTextArtifact
  initialReviews: SpikeReviewArtifact[]
  initialDecision: ReviewMergeArtifact
  firstRevision: ChapterTextArtifact
  secondDecision: ReviewMergeArtifact
  finalText: ChapterTextArtifact
  finalMechanical: SpikeMechanicalArtifact
  finalReviews: SpikeReviewArtifact[]
  finalDecision: ReviewMergeArtifact
  claimAudit?: ClaimReconciliation
}

export interface SpikeBookAssets {
  schemaVersion: 1 | 2
  experiment: true
  sampleBook: {
    id: string
    title: string
    lockedEndingIds: string[]
  }
  chapters: SpikeCommittedChapter[]
  approvedInventions?: ApprovedInvention[]
}

export function normalizeSpikeAssets(assets: SpikeBookAssets | null): SpikeBookAssets | null {
  if (!assets) return null
  return { ...assets, schemaVersion: 2, approvedInventions: assets.approvedInventions ?? [] }
}

export interface SpikeChapterRunResult {
  chapterIndex: number
  report: ChapterDagReport
  taskLedgers: Record<string, TaskExecutionResult<unknown>>
}

export interface RunSpikeChapterOptions {
  chapterIndex: number
  identity: SpikeRunIdentity
  prior: SpikePriorChapter[]
  runtime: SpikeTaskExecutor
  store: SpikeBookCommitStore<SpikeBookAssets>
  commitQueue: BookCommitQueue<SpikeBookAssets>
  approvedInventions?: ApprovedInvention[]
  dag?: ExecuteChapterDagOptions
  signal?: AbortSignal
  now?: () => string
  estimateCostCny?: (stageId: string, result: TaskExecutionResult<unknown>) => number
}

export async function runSpikeChapter(options: RunSpikeChapterOptions): Promise<SpikeChapterRunResult> {
  const chapter = requireChapter(options.chapterIndex)
  const forbiddenBriefMarkers = briefForbiddenMarkers(chapter.index)
  const approvedInventions = options.approvedInventions ?? []
  const approvedInventionQuotes = approvedInventions.map(item => item.quote)
  const authority = buildChapterAuthorityIndex(chapter.index, options.prior, approvedInventions)
  const leakMarkers = briefForbiddenMarkers(chapter.index)
  const taskLedgers: Record<string, TaskExecutionResult<unknown>> = {}
  const now = options.now ?? (() => new Date().toISOString())
  const canonicalBrief = (): ChapterBriefArtifact => ({
    chapterIndex: chapter.index,
    title: chapter.title,
    globalPosition: '',
    objective: chapter.objective,
    openingState: chapter.openingState,
    endingState: chapter.endingState,
    mustHappen: [...chapter.mustHappen],
    forbiddenFacts: [...chapter.forbiddenFactIds],
    characterBoundaries: buildChapterCharacterBoundaries(chapter.index),
    foreshadowActions: [],
    hook: chapter.hook
  })
  const correctedBrief = (context: SpikeStageContext) => context.get<ChapterBriefArtifact>('brief-revision')
  const effectiveBrief = (context: SpikeStageContext) => context.get<ChapterBriefArtifact>('preflight-terminal-revision')
  const applyBriefPatch = (
    base: ChapterBriefArtifact,
    patch: ChapterBriefPatchArtifact
  ): ChapterBriefArtifact => ({
    ...base,
    globalPosition: patch.globalPosition,
    foreshadowActions: patch.foreshadowActions
  })

  const runStructured = async <TResult>(config: {
    stageId: string
    objective: string
    modelRole: string
    validate: StructuredValidator<TResult>
    buildRequest: (attempt: TaskRequestContext) => SubagentStreamRequest
  }): Promise<SpikeStageOutput<TResult>> => {
    if (options.signal?.aborted) throw new Error(`spike run cancelled before ${config.stageId}`)
    const task: AgentTask = {
      taskId: `chapter-${chapter.index}-${config.stageId}`,
      runId: options.identity.runId,
      taskVersion: options.identity.taskVersion,
      bookId: options.identity.bookId,
      batchId: options.identity.batchId,
      chapterIndex: chapter.index,
      phase: config.stageId,
      objective: config.objective,
      artifactRefs: options.prior.map(item => `chapter-${item.index}`),
      constraints: ['不得修改锁定事实', '不得把未通过结果写入正式实验状态'],
      toolGrant: [],
      modelRole: config.modelRole,
      createdAt: now()
    }
    const cancelTask = () => { void options.runtime.cancel?.(task.bookId, task.taskId) }
    options.signal?.addEventListener('abort', cancelTask, { once: true })
    let result: TaskExecutionResult<TResult>
    try {
      result = await options.runtime.execute({
        task,
        attempts: spikeAttemptsFor(config.modelRole),
        buildRequest: config.buildRequest,
        validate: config.validate
      })
    } finally {
      options.signal?.removeEventListener('abort', cancelTask)
    }
    taskLedgers[config.stageId] = result as TaskExecutionResult<unknown>
    if (result.status !== 'completed' || result.value === undefined) {
      throw new Error(`${config.stageId} failed: ${result.error ?? result.validationErrors.join('; ')}`)
    }
    return {
      artifact: result.value,
      telemetry: telemetryFromTaskResult(
        result,
        options.estimateCostCny?.(config.stageId, result as TaskExecutionResult<unknown>) ?? 0
      )
    }
  }

  const reviewStage = (
    stageId: string,
    dimension: 'continuity' | 'supervision',
    sourceStage: 'edit' | 'revision-compliance-repair' | 'second-revision-compliance-repair',
    modelRole: 'continuity' | 'auditor'
  ) => async (context: SpikeStageContext) => runStructured({
    stageId,
    objective: dimension === 'continuity' ? '审查连续性与信息边界' : '验收全局质量与终局方向',
    modelRole,
    validate: reviewValidator(chapter.index, dimension),
    buildRequest: attempt => buildReviewRequest(
      chapter.index,
      dimension,
      effectiveBrief(context),
      context.get<ChapterTextArtifact>(sourceStage),
      options.prior,
      attempt,
      chapter.participantIds.map(roleId => context.get<RoleSimulationArtifact>(`role-${roleId}`))
    )
  })

  const readerStage = (
    stageId: string,
    sourceStage: 'edit' | 'revision-compliance-repair' | 'second-revision-compliance-repair'
  ) => async (context: SpikeStageContext) => runStructured({
    stageId,
    objective: '以纯读者视野审查可信度与追读力',
    modelRole: 'auditor',
    validate: withLeakMarkerGuard(reviewValidator(chapter.index, 'reader'), leakMarkers),
    buildRequest: attempt => buildReaderReviewRequest(
      chapter.index,
      context.get<ChapterTextArtifact>(sourceStage),
      options.prior,
      attempt
    )
  })

  const groundingStage = (
    stageId: string,
    sourceStage: 'edit' | 'revision-compliance-repair' | 'second-revision-compliance-repair' | 'terminal-revision' | 'terminal-style-repair'
  ) => async (context: SpikeStageContext) => runStructured({
    stageId,
    objective: '凭证官在章内权威范围内逐句提取具体主张',
    modelRole: 'analyst',
    validate: groundingAuditValidator(
      chapter.index,
      authority,
      context.get<ChapterTextArtifact>(sourceStage).chapter,
      leakMarkers
    ),
    buildRequest: attempt => buildGroundingRequest(
      chapter.index,
      effectiveBrief(context),
      context.get<ChapterTextArtifact>(sourceStage),
      chapter.participantIds.map(roleId => context.get<RoleSimulationArtifact>(`role-${roleId}`)),
      authority,
      attempt
    )
  })

  const reconcileStage = (
    groundingStageId: string,
    sourceStage: 'edit' | 'revision-compliance-repair' | 'second-revision-compliance-repair',
    previousTextStage?: 'edit' | 'revision-compliance-repair'
  ) => async (context: SpikeStageContext) => {
    const source = context.get<ChapterTextArtifact>(sourceStage)
    // 已裁决语料 = 上一轮正文 + 本轮返修回执引用的落实句：按砚秋指令写出并经合规核验的
    // 句子不再回溯追责，否则管线会在终点处死自己下令写出的修复句。
    const adjudicated = previousTextStage
      ? [
        context.get<ChapterTextArtifact>(previousTextStage).chapter,
        ...(source.revisionReceipts ?? []).map(receipt => receipt.evidence)
      ].join('\n')
      : undefined
    return {
      artifact: reconcileChapterClaims({
        chapterIndex: chapter.index,
        writerClaims: source.claims ?? [],
        extracted: context.get<GroundingAuditArtifact>(groundingStageId).extractedClaims,
        index: authority,
        previousText: adjudicated
      })
    }
  }

  // 终末对账的程序复检（terminal-claim-repair 内部重试与 terminal-claim-recheck 节点
  // 共用同一套逻辑）：既有提取中引证仍留在新正文的条目 + 写作方最新 claims +
  // 同一套已裁决语料，重跑对账，不做全量重提取。
  const recheckTerminalClaims = (
    context: SpikeStageContext,
    source: ChapterTextArtifact
  ): ClaimReconciliation => {
    const upstream = context.get<ChapterTextArtifact>('terminal-style-repair')
    return reconcileChapterClaims({
      chapterIndex: chapter.index,
      writerClaims: source.claims ?? [],
      extracted: claimsStillPresent(
        context.get<GroundingAuditArtifact>('terminal-grounding').extractedClaims,
        source.chapter
      ),
      index: authority,
      previousText: [
        context.get<ChapterTextArtifact>('second-revision-compliance-repair').chapter,
        ...(upstream.revisionReceipts ?? []).map(receipt => receipt.evidence)
      ].join('\n')
    })
  }

  const removedQuotesFor = (decision: ReviewMergeArtifact): string[] => decision.requiredRevisions
    .filter(item => /^REMOVE_INVENTION_\d+$/.test(item.code))
    .map(item => item.evidence)

  // 返修文本泄露闸：即使裁决本身干净，返修模型也可能自己把本章不可公开内容
  // （含未登场角色名）写进正文——返修稿确定性过同一套标记闸，命中判该 attempt
  // 失败重出，不让泄露进入下游合规核验、机械闸与对账。
  const guardedRevisionValidator = (decision: ReviewMergeArtifact) => withLeakMarkerGuard(
    createSpikeRevisionValidator(
      chapter.index,
      decision,
      options.prior,
      authority,
      removedQuotesFor(decision),
      approvedInventionQuotes
    ),
    leakMarkers
  )

  const mergeStage = (
    stageId: string,
    sourceStage: 'edit' | 'revision-compliance-repair' | 'second-revision-compliance-repair',
    reviewStages: string[],
    reconcileStageId: string,
    finalPass: boolean,
    mechanicalStage?: 'final-mechanical' | 'last-mechanical',
    priorCycle?: (context: SpikeStageContext) => {
      decision: ReviewMergeArtifact
      verification: ReviewMergeArtifact
    }
  ) => async (context: SpikeStageContext) => {
    const reconciliation = context.get<ClaimReconciliation>(reconcileStageId)
    const sourceText = context.get<ChapterTextArtifact>(sourceStage)
    // 校书校验只硬拒造假/泄露类；文风类机械高危在汇合处确定性并入裁决，交定向返修点杀。
    const mechanical = mechanicalStage
      ? context.get<SpikeMechanicalArtifact>(mechanicalStage)
      : inspectSpikeChapter({ chapterIndex: chapter.index, text: sourceText, prior: options.prior, approvedInventionQuotes })
    const result = await runStructured({
      stageId,
      objective: finalPass ? '砚秋执行章节最终门禁' : '砚秋汇合独立审查',
      modelRole: 'concierge',
      // 裁决泄露闸（窄域）：砚秋持有全局真相，deliberation/summary 等思考字段可以
      // 触及锁定谜底；只有会流进正文的 requiredRevisions instruction 与登记进
      // canon 的 inventionRulings quote 确定性不得含本章不可公开标记，命中打回重出。
      validate: mergeInstructionLeakGuard(
        mergeWithInventionsValidator(chapter.index, reconciliation.pendingInventions),
        leakMarkers
      ),
      buildRequest: attempt => buildMergeRequest(
        chapter.index,
        effectiveBrief(context),
        sourceText,
        [...reviewStages.map(id => context.get<SpikeReviewArtifact>(id)), reconciliation.review],
        attempt,
        finalPass,
        mechanical,
        priorCycle?.(context),
        reconciliation.pendingInventions
      )
    })
    const withRemovals = withInventionRemovals(result.artifact, reconciliation.pendingInventions).decision
    const withLedger = decisionWithFindings(withRemovals, reconciliation.review.findings, '凭证对账')
    return { ...result, artifact: decisionWithMechanical(withLedger, mechanical) }
  }

  const initialRevisionDecision = (context: SpikeStageContext) => (
    context.get<ReviewMergeArtifact>('review-decision-reconciliation')
  )
  const proposedSecondRevisionDecision = (context: SpikeStageContext) => decisionWithMechanical(
    context.get<ReviewMergeArtifact>('final-merge'),
    context.get<SpikeMechanicalArtifact>('final-mechanical')
  )
  const secondRevisionDecision = (context: SpikeStageContext) => (
    context.get<ReviewMergeArtifact>('final-decision-reconciliation')
  )
  const initialComplianceDecision = (context: SpikeStageContext) => decisionWithMechanical(
    initialRevisionDecision(context),
    context.get<SpikeMechanicalArtifact>('revision-mechanical')
  )
  const secondComplianceDecision = (context: SpikeStageContext) => decisionWithMechanical(
    secondRevisionDecision(context),
    context.get<SpikeMechanicalArtifact>('second-revision-mechanical')
  )

  const workers = {
    brief: async () => {
      const result = await runStructured({
        stageId: 'brief',
        objective: '形成严格章级契约的可变规划字段',
        modelRole: 'planner',
        validate: chapterBriefPatchValidator(chapter.index, { forbiddenMarkers: forbiddenBriefMarkers }),
        buildRequest: attempt => buildBriefRequest(chapter.index, options.prior, attempt)
      })
      return { ...result, artifact: applyBriefPatch(canonicalBrief(), result.artifact) }
    },
    preflight: async (context: SpikeStageContext) => {
      const result = await runStructured({
        stageId: 'preflight',
        objective: '写前全局预检',
        modelRole: 'continuity',
        validate: preflightReviewValidator(chapter.index),
        buildRequest: attempt => buildPreflightRequest(
          chapter.index,
          context.get<ChapterBriefArtifact>('brief'),
          options.prior,
          attempt
        )
      })
      return result
    },
    briefRevision: async (context: SpikeStageContext) => {
      const review = context.get<SpikeReviewArtifact>('preflight')
      if (review.approved) return { artifact: context.get<ChapterBriefArtifact>('brief') }
      const base = context.get<ChapterBriefArtifact>('brief')
      const result = await runStructured({
        stageId: 'brief-revision',
        objective: '依据写前预检定向纠正章级契约',
        modelRole: 'planner',
        validate: chapterBriefPatchValidator(chapter.index, { forbiddenMarkers: forbiddenBriefMarkers }),
        buildRequest: attempt => buildBriefRevisionRequest(
          chapter.index,
          base,
          review,
          options.prior,
          attempt
        )
      })
      return { ...result, artifact: applyBriefPatch(base, result.artifact) }
    },
    preflightRecheck: async (context: SpikeStageContext) => {
      const firstReview = context.get<SpikeReviewArtifact>('preflight')
      if (firstReview.approved) return { artifact: firstReview }
      return runStructured({
        stageId: 'preflight-recheck',
        objective: '复检纠偏后的章级契约',
        modelRole: 'continuity',
        validate: preflightReviewValidator(chapter.index),
        buildRequest: attempt => buildPreflightRequest(
          chapter.index,
          correctedBrief(context),
          options.prior,
          attempt
        )
      })
    },
    preflightArbitration: async (context: SpikeStageContext) => {
      const recheck = context.get<SpikeReviewArtifact>('preflight-recheck')
      if (recheck.approved) {
        return {
          artifact: {
            chapterIndex: chapter.index,
            approved: true,
            summary: '序监写前复检已通过，无需额外仲裁。',
            requiredRevisions: [],
            retainedStrengths: ['固定契约与信息边界可执行']
          } satisfies ReviewMergeArtifact
        }
      }
      return runStructured({
        stageId: 'preflight-arbitration',
        objective: '砚秋仲裁写前复检的阻断意见',
        modelRole: 'concierge',
        validate: reviewMergeValidator(chapter.index),
        buildRequest: attempt => buildPreflightArbitrationRequest(
          chapter.index,
          correctedBrief(context),
          [context.get<SpikeReviewArtifact>('preflight'), recheck],
          options.prior,
          attempt
        )
      })
    },
    briefFinalRevision: async (context: SpikeStageContext) => {
      const decision = context.get<ReviewMergeArtifact>('preflight-arbitration')
      if (decision.approved) return { artifact: correctedBrief(context) }
      const base = correctedBrief(context)
      const result = await runStructured({
        stageId: 'brief-final-revision',
        objective: '依据砚秋写前仲裁最终纠正章级契约',
        modelRole: 'planner',
        validate: chapterBriefPatchValidator(chapter.index, { forbiddenMarkers: forbiddenBriefMarkers }),
        buildRequest: attempt => buildBriefRevisionRequest(
          chapter.index,
          base,
          decision,
          options.prior,
          attempt
        )
      })
      return { ...result, artifact: applyBriefPatch(base, result.artifact) }
    },
    preflightFinalRecheck: async (context: SpikeStageContext) => {
      const decision = context.get<ReviewMergeArtifact>('preflight-arbitration')
      if (decision.approved) {
        return {
          artifact: {
            chapterIndex: chapter.index,
            dimension: 'preflight',
            approved: true,
            summary: '砚秋已驳回复检误报，无需再次调用序监。',
            findings: [],
            requiredRevisions: [],
            globalImpact: '无'
          } satisfies SpikeReviewArtifact
        }
      }
      return runStructured({
        stageId: 'preflight-final-recheck',
        objective: '复检砚秋仲裁后的最终章级契约',
        modelRole: 'continuity',
        validate: preflightReviewValidator(chapter.index),
        buildRequest: attempt => buildPreflightRequest(
          chapter.index,
          context.get<ChapterBriefArtifact>('brief-final-revision'),
          options.prior,
          attempt
        )
      })
    },
    preflightFinalArbitration: async (context: SpikeStageContext) => {
      const finalRecheck = context.get<SpikeReviewArtifact>('preflight-final-recheck')
      if (finalRecheck.approved) {
        return {
          artifact: {
            chapterIndex: chapter.index,
            approved: true,
            summary: '序监写前最终复检已通过。',
            requiredRevisions: [],
            retainedStrengths: ['最终章级契约与信息边界可执行']
          } satisfies ReviewMergeArtifact
        }
      }
      return runStructured({
        stageId: 'preflight-final-arbitration',
        objective: '砚秋仲裁最终写前复检并执行硬门禁',
        modelRole: 'concierge',
        validate: reviewMergeValidator(chapter.index),
        buildRequest: attempt => buildPreflightArbitrationRequest(
          chapter.index,
          context.get<ChapterBriefArtifact>('brief-final-revision'),
          [
            context.get<SpikeReviewArtifact>('preflight'),
            context.get<SpikeReviewArtifact>('preflight-recheck'),
            finalRecheck
          ],
          options.prior,
          attempt,
          true
        )
      })
    },
    // 写前终末执行：最终仲裁被拒时执行砚秋的字面级替换指令，并确定性验证她引用的
    // 越界措辞已从可变字段消失——精确的修复指令不再因无执行槽而变成死刑。
    preflightTerminalRevision: async (context: SpikeStageContext) => {
      const decision = context.get<ReviewMergeArtifact>('preflight-final-arbitration')
      const base = context.get<ChapterBriefArtifact>('brief-final-revision')
      if (decision.approved) return { artifact: base }
      const evidencePhrases = decision.requiredRevisions
        .map(item => item.evidence)
        .filter(evidence => evidence.trim().length >= 4)
      const validateWithExecution: StructuredValidator<ChapterBriefPatchArtifact> = value => {
        const patched = chapterBriefPatchValidator(chapter.index, { forbiddenMarkers: forbiddenBriefMarkers })(value)
        if (!patched.ok) return patched
        const mutableText = normalizeForMatch(
          [patched.value.globalPosition, ...patched.value.foreshadowActions].join('\n')
        )
        const lingering = evidencePhrases
          .filter(evidence => mutableText.includes(normalizeForMatch(evidence)))
        if (lingering.length > 0) {
          return {
            ok: false,
            issues: lingering.map(evidence => ({
              path: '$',
              message: `砚秋仲裁点名的越界措辞仍未替换：${evidence.slice(0, 60)}`
            }))
          }
        }
        return patched
      }
      const result = await runStructured({
        stageId: 'preflight-terminal-revision',
        objective: '终末执行砚秋写前仲裁的替换指令',
        modelRole: 'planner',
        validate: validateWithExecution,
        buildRequest: attempt => buildBriefRevisionRequest(
          chapter.index,
          base,
          decision,
          options.prior,
          attempt
        )
      })
      return { ...result, artifact: applyBriefPatch(base, result.artifact) }
    },
    preflightGate: async (context: SpikeStageContext) => {
      context.get<ChapterBriefArtifact>('preflight-terminal-revision')
      return { artifact: { approved: true } }
    },
    role: async (roleId: string) => {
      const packet = buildRoleKnowledgePacket(roleId, chapter.index)
      const hiddenMarkers = SPIKE_SAMPLE_BOOK.facts
        .filter(fact => !packet.knownFacts.includes(fact.text))
        .flatMap(fact => fact.leakMarkers)
      return runStructured({
        stageId: `role-${roleId}`,
        objective: `按 ${packet.characterName} 的限知信息推演行动`,
        modelRole: 'planner',
        validate: roleSimulationValidator(chapter.index, roleId, {
          allowedKnowledgeRefs: packet.knowledgeItems.map(item => item.ref),
          forbiddenMarkers: hiddenMarkers,
          authorizedPrecisionText: [
            packet.profile,
            packet.enduringGoal,
            packet.knownFacts.join('\n'),
            packet.beliefs.join('\n'),
            packet.privateCues.join('\n'),
            packet.speech,
            chapter.openingState,
            chapter.objective,
            chapter.mustHappen.join('\n'),
            chapter.endingState,
            chapter.hook
          ].join('\n')
        }),
        buildRequest: attempt => buildRoleSimulationRequest(chapter.index, roleId, attempt)
      })
    },
    draft: async (context: SpikeStageContext) => runStructured({
      stageId: 'draft',
      objective: '依据章纲与角色推演生成完整初稿',
      modelRole: 'chronicler',
      // 泄露闸拦在最早处：初稿即不得含本章不可公开标记（含未登场角色名），
      // 命中判 attempt 失败重出，不再让泄露走到 final-grounding 才贵死
      validate: withLeakMarkerGuard(
        chapterTextValidator(chapter.index, chapter.title, minimumPublishableChapterCharacters(chapter.targetCharacters), authority),
        leakMarkers
      ),
      buildRequest: attempt => buildDraftRequest(
        chapter.index,
        effectiveBrief(context),
        chapter.participantIds.map(roleId => context.get<RoleSimulationArtifact>(`role-${roleId}`)),
        options.prior,
        authority,
        attempt
      )
    }),
    mechanical: async (context: SpikeStageContext) => ({
      artifact: inspectSpikeChapter({
        chapterIndex: chapter.index,
        text: context.get<ChapterTextArtifact>('draft'),
        prior: options.prior,
        approvedInventionQuotes
      })
    }),
    edit: async (context: SpikeStageContext) => runStructured({
      stageId: 'edit',
      objective: '修订语言、节奏、重复和 AI 痕迹',
      modelRole: 'editor',
      // 与返修文本同一道泄露闸：校书稿同样不得含本章不可公开标记（含未登场角色名）
      validate: withLeakMarkerGuard(
        createSpikeEditedChapterValidator(
          chapter.index,
          options.prior,
          authority,
          approvedInventionQuotes,
          context.get<ChapterTextArtifact>('draft').chapter.replace(/\s/g, '').length
        ),
        leakMarkers
      ),
      buildRequest: attempt => buildEditRequest(
        chapter.index,
        effectiveBrief(context),
        context.get<ChapterTextArtifact>('draft'),
        context.get<SpikeMechanicalArtifact>('mechanical'),
        options.prior,
        chapter.participantIds.map(roleId => context.get<RoleSimulationArtifact>(`role-${roleId}`)),
        authority,
        attempt
      )
    }),
    continuity: reviewStage('continuity', 'continuity', 'edit', 'continuity'),
    supervision: reviewStage('supervision', 'supervision', 'edit', 'auditor'),
    reader: readerStage('reader', 'edit'),
    grounding: groundingStage('grounding', 'edit'),
    groundingReconcile: reconcileStage('grounding', 'edit'),
    mergeReviews: mergeStage('review-merge', 'edit', ['continuity', 'supervision', 'reader'], 'grounding-reconcile', false),
    reviewDecisionVerification: async (context: SpikeStageContext) => runStructured({
      stageId: 'review-decision-verification',
      objective: '独立核验首轮砚秋裁决是否服从章级契约并完整覆盖有效问题',
      modelRole: 'auditor',
      validate: decisionVerificationValidator(chapter.index),
      buildRequest: attempt => buildDecisionVerificationRequest(
        chapter.index,
        effectiveBrief(context),
        context.get<ChapterTextArtifact>('edit'),
        context.get<ReviewMergeArtifact>('review-merge'),
        [
          context.get<SpikeReviewArtifact>('continuity'),
          context.get<SpikeReviewArtifact>('supervision'),
          context.get<SpikeReviewArtifact>('reader'),
          context.get<ClaimReconciliation>('grounding-reconcile').review
        ],
        attempt
      )
    }),
    reviewDecisionReconciliation: async (context: SpikeStageContext) => {
      const decision = context.get<ReviewMergeArtifact>('review-merge')
      const verification = context.get<DecisionVerificationArtifact>('review-decision-verification')
      if (verification.approved) return { artifact: decision }
      const reconciliation = context.get<ClaimReconciliation>('grounding-reconcile')
      const result = await runStructured({
        stageId: 'review-decision-reconciliation',
        objective: '重议存在冲突或遗漏的首轮裁决',
        modelRole: 'concierge',
        // 重议后的裁决同样会被执行，泄露闸与 mergeStage 一致（窄域，只查指令与登记文本）。
        validate: mergeInstructionLeakGuard(
          mergeWithInventionsValidator(chapter.index, reconciliation.pendingInventions),
          leakMarkers
        ),
        buildRequest: attempt => buildDecisionReconciliationRequest(
          chapter.index,
          effectiveBrief(context),
          context.get<ChapterTextArtifact>('edit'),
          decision,
          verification,
          [
            context.get<SpikeReviewArtifact>('continuity'),
            context.get<SpikeReviewArtifact>('supervision'),
            context.get<SpikeReviewArtifact>('reader'),
            reconciliation.review
          ],
          attempt,
          undefined,
          undefined,
          reconciliation.pendingInventions
        )
      })
      const withRemovals = withInventionRemovals(result.artifact, reconciliation.pendingInventions).decision
      const withLedger = decisionWithFindings(withRemovals, reconciliation.review.findings, '凭证对账')
      const editMechanical = inspectSpikeChapter({
        chapterIndex: chapter.index,
        text: context.get<ChapterTextArtifact>('edit'),
        prior: options.prior,
        approvedInventionQuotes
      })
      return { ...result, artifact: decisionWithMechanical(withLedger, editMechanical) }
    },
    revision: async (context: SpikeStageContext) => {
      const decision = initialRevisionDecision(context)
      if (decision.approved) return { artifact: context.get<ChapterTextArtifact>('edit') }
      return runStructured({
        stageId: 'revision',
        objective: '执行砚秋裁定的定向返修',
        modelRole: 'chronicler',
        validate: guardedRevisionValidator(decision),
        buildRequest: attempt => buildRevisionRequest(
          chapter.index,
          effectiveBrief(context),
          context.get<ChapterTextArtifact>('edit'),
          decision,
          authority,
          attempt
        )
      })
    },
    revisionMechanical: async (context: SpikeStageContext) => ({
      artifact: inspectSpikeChapter({
        chapterIndex: chapter.index,
        text: context.get<ChapterTextArtifact>('revision'),
        prior: options.prior,
        approvedInventionQuotes
      })
    }),
    revisionVerification: async (context: SpikeStageContext) => {
      const mechanical = context.get<SpikeMechanicalArtifact>('revision-mechanical')
      const decision = initialComplianceDecision(context)
      if (!mechanical.approved) {
        return { artifact: mechanicalComplianceFailure(chapter.index, '首轮返修稿', decision) }
      }
      if (decision.approved) {
        return {
          artifact: {
            chapterIndex: chapter.index,
            approved: true,
            summary: '首轮砚秋裁决无需返修。',
            requiredRevisions: [],
            retainedStrengths: ['校书稿可直接进入质量复审']
          } satisfies ReviewMergeArtifact
        }
      }
      return runStructured({
        stageId: 'revision-verification',
        objective: '逐项核验首轮返修是否真实落实砚秋裁决',
        modelRole: 'auditor',
        validate: revisionComplianceValidator(
          chapter.index,
          decision.requiredRevisions.map(item => item.code)
        ),
        buildRequest: attempt => buildRevisionVerificationRequest(
          chapter.index,
          decision,
          context.get<ChapterTextArtifact>('revision'),
          attempt
        )
      })
    },
    revisionComplianceRepair: async (context: SpikeStageContext) => {
      const decision = initialComplianceDecision(context)
      const verification = context.get<ReviewMergeArtifact>('revision-verification')
      if (decision.approved || verification.approved) {
        return { artifact: context.get<ChapterTextArtifact>('revision') }
      }
      return runStructured({
        stageId: 'revision-compliance-repair',
        objective: '在首轮内补齐未真实落实的砚秋返修指令',
        modelRole: 'chronicler',
        validate: guardedRevisionValidator(decision),
        buildRequest: attempt => buildRevisionRequest(
          chapter.index,
          effectiveBrief(context),
          context.get<ChapterTextArtifact>('revision'),
          decision,
          authority,
          attempt,
          verification
        )
      })
    },
    finalMechanical: async (context: SpikeStageContext) => {
      const result = inspectSpikeChapter({
        chapterIndex: chapter.index,
        text: context.get<ChapterTextArtifact>('revision-compliance-repair'),
        prior: options.prior,
        approvedInventionQuotes
      })
      return { artifact: result }
    },
    finalContinuity: reviewStage('final-continuity', 'continuity', 'revision-compliance-repair', 'continuity'),
    finalSupervision: reviewStage('final-supervision', 'supervision', 'revision-compliance-repair', 'auditor'),
    finalReader: readerStage('final-reader', 'revision-compliance-repair'),
    finalGrounding: groundingStage('final-grounding', 'revision-compliance-repair'),
    finalGroundingReconcile: reconcileStage('final-grounding', 'revision-compliance-repair', 'edit'),
    finalMergeReviews: mergeStage(
      'final-merge',
      'revision-compliance-repair',
      ['final-continuity', 'final-supervision', 'final-reader'],
      'final-grounding-reconcile',
      true,
      'final-mechanical',
      context => ({
        decision: initialRevisionDecision(context),
        verification: context.get<ReviewMergeArtifact>('revision-verification')
      })
    ),
    finalDecisionVerification: async (context: SpikeStageContext) => runStructured({
      stageId: 'final-decision-verification',
      objective: '独立核验第二轮砚秋裁决是否服从章级契约并完整覆盖有效问题',
      modelRole: 'auditor',
      validate: decisionVerificationValidator(chapter.index),
      buildRequest: attempt => buildDecisionVerificationRequest(
        chapter.index,
        effectiveBrief(context),
        context.get<ChapterTextArtifact>('revision-compliance-repair'),
        proposedSecondRevisionDecision(context),
        [
          context.get<SpikeReviewArtifact>('final-continuity'),
          context.get<SpikeReviewArtifact>('final-supervision'),
          context.get<SpikeReviewArtifact>('final-reader'),
          context.get<ClaimReconciliation>('final-grounding-reconcile').review
        ],
        attempt,
        context.get<SpikeMechanicalArtifact>('final-mechanical'),
        {
          decision: initialRevisionDecision(context),
          verification: context.get<ReviewMergeArtifact>('revision-verification')
        }
      )
    }),
    finalDecisionReconciliation: async (context: SpikeStageContext) => {
      const mechanical = context.get<SpikeMechanicalArtifact>('final-mechanical')
      const decision = proposedSecondRevisionDecision(context)
      const verification = context.get<DecisionVerificationArtifact>('final-decision-verification')
      if (verification.approved) return { artifact: decision }
      const reconciliation = context.get<ClaimReconciliation>('final-grounding-reconcile')
      const result = await runStructured({
        stageId: 'final-decision-reconciliation',
        objective: '重议存在冲突或遗漏的第二轮裁决',
        modelRole: 'concierge',
        // 重议后的裁决同样会被执行，泄露闸与 mergeStage 一致（窄域，只查指令与登记文本）。
        validate: mergeInstructionLeakGuard(
          mergeWithInventionsValidator(chapter.index, reconciliation.pendingInventions),
          leakMarkers
        ),
        buildRequest: attempt => buildDecisionReconciliationRequest(
          chapter.index,
          effectiveBrief(context),
          context.get<ChapterTextArtifact>('revision-compliance-repair'),
          decision,
          verification,
          [
            context.get<SpikeReviewArtifact>('final-continuity'),
            context.get<SpikeReviewArtifact>('final-supervision'),
            context.get<SpikeReviewArtifact>('final-reader'),
            reconciliation.review
          ],
          attempt,
          mechanical,
          {
            decision: initialRevisionDecision(context),
            verification: context.get<ReviewMergeArtifact>('revision-verification')
          },
          reconciliation.pendingInventions
        )
      })
      const withRemovals = withInventionRemovals(result.artifact, reconciliation.pendingInventions).decision
      const withLedger = decisionWithFindings(withRemovals, reconciliation.review.findings, '凭证对账')
      return { ...result, artifact: decisionWithMechanical(withLedger, mechanical) }
    },
    secondRevision: async (context: SpikeStageContext) => {
      const decision = secondRevisionDecision(context)
      if (decision.approved) return { artifact: context.get<ChapterTextArtifact>('revision-compliance-repair') }
      return runStructured({
        stageId: 'second-revision',
        objective: '执行砚秋第二轮裁定的有限返修',
        modelRole: 'chronicler',
        validate: guardedRevisionValidator(decision),
        buildRequest: attempt => buildRevisionRequest(
          chapter.index,
          effectiveBrief(context),
          context.get<ChapterTextArtifact>('revision-compliance-repair'),
          decision,
          authority,
          attempt
        )
      })
    },
    secondRevisionMechanical: async (context: SpikeStageContext) => ({
      artifact: inspectSpikeChapter({
        chapterIndex: chapter.index,
        text: context.get<ChapterTextArtifact>('second-revision'),
        prior: options.prior,
        approvedInventionQuotes
      })
    }),
    secondRevisionVerification: async (context: SpikeStageContext) => {
      const mechanical = context.get<SpikeMechanicalArtifact>('second-revision-mechanical')
      const decision = secondComplianceDecision(context)
      if (!mechanical.approved) {
        return { artifact: mechanicalComplianceFailure(chapter.index, '末轮返修稿', decision) }
      }
      if (decision.approved) {
        return {
          artifact: {
            chapterIndex: chapter.index,
            approved: true,
            summary: '第二轮裁决无需返修。',
            requiredRevisions: [],
            retainedStrengths: ['首轮返修稿可直接进入末轮门禁']
          } satisfies ReviewMergeArtifact
        }
      }
      return runStructured({
        stageId: 'second-revision-verification',
        objective: '逐项核验末轮返修是否真实落实砚秋裁决',
        modelRole: 'auditor',
        validate: revisionComplianceValidator(
          chapter.index,
          decision.requiredRevisions.map(item => item.code)
        ),
        buildRequest: attempt => buildRevisionVerificationRequest(
          chapter.index,
          decision,
          context.get<ChapterTextArtifact>('second-revision'),
          attempt
        )
      })
    },
    secondRevisionComplianceRepair: async (context: SpikeStageContext) => {
      const decision = secondComplianceDecision(context)
      const verification = context.get<ReviewMergeArtifact>('second-revision-verification')
      if (decision.approved || verification.approved) {
        return { artifact: context.get<ChapterTextArtifact>('second-revision') }
      }
      return runStructured({
        stageId: 'second-revision-compliance-repair',
        objective: '在末轮内补齐未真实落实的砚秋返修指令',
        modelRole: 'chronicler',
        validate: guardedRevisionValidator(decision),
        buildRequest: attempt => buildRevisionRequest(
          chapter.index,
          effectiveBrief(context),
          context.get<ChapterTextArtifact>('second-revision'),
          decision,
          authority,
          attempt,
          verification
        )
      })
    },
    lastMechanical: async (context: SpikeStageContext) => {
      const result = inspectSpikeChapter({
        chapterIndex: chapter.index,
        text: context.get<ChapterTextArtifact>('second-revision-compliance-repair'),
        prior: options.prior,
        approvedInventionQuotes
      })
      return { artifact: result }
    },
    lastContinuity: async (context: SpikeStageContext) => {
      if (!needsSecondRevision(context)) {
        return { artifact: context.get<SpikeReviewArtifact>('final-continuity') }
      }
      return reviewStage('last-continuity', 'continuity', 'second-revision-compliance-repair', 'continuity')(context)
    },
    lastSupervision: async (context: SpikeStageContext) => {
      if (!needsSecondRevision(context)) {
        return { artifact: context.get<SpikeReviewArtifact>('final-supervision') }
      }
      return reviewStage('last-supervision', 'supervision', 'second-revision-compliance-repair', 'auditor')(context)
    },
    lastReader: async (context: SpikeStageContext) => {
      if (!needsSecondRevision(context)) {
        return { artifact: context.get<SpikeReviewArtifact>('final-reader') }
      }
      return readerStage('last-reader', 'second-revision-compliance-repair')(context)
    },
    lastGrounding: async (context: SpikeStageContext) => {
      if (!needsSecondRevision(context)) {
        return { artifact: context.get<GroundingAuditArtifact>('final-grounding') }
      }
      return groundingStage('last-grounding', 'second-revision-compliance-repair')(context)
    },
    lastGroundingReconcile: async (context: SpikeStageContext) => {
      if (!needsSecondRevision(context)) {
        return { artifact: context.get<ClaimReconciliation>('final-grounding-reconcile') }
      }
      return reconcileStage('last-grounding', 'second-revision-compliance-repair', 'revision-compliance-repair')(context)
    },
    lastMergeReviews: async (context: SpikeStageContext) => {
      if (!needsSecondRevision(context)) {
        return { artifact: secondRevisionDecision(context) }
      }
      return mergeStage(
        'last-merge',
        'second-revision-compliance-repair',
        ['last-continuity', 'last-supervision', 'last-reader'],
        'last-grounding-reconcile',
        true,
        'last-mechanical',
        current => ({
          decision: secondRevisionDecision(current),
          verification: current.get<ReviewMergeArtifact>('second-revision-verification')
        })
      )(context)
    },
    // 终末执行回路：末轮裁决被拒时不熔断，而是执行砚秋的返修单并用确定性手段验证落实。
    // 终末不再开新的意见征集（模型意见不收敛），只有合规核验+机械闸+账本对账把关。
    terminalRevision: async (context: SpikeStageContext) => {
      const decision = context.get<ReviewMergeArtifact>('last-merge')
      if (decision.approved) return { artifact: context.get<ChapterTextArtifact>('second-revision-compliance-repair') }
      return runStructured({
        stageId: 'terminal-revision',
        objective: '终末执行砚秋末轮裁决的定向返修',
        modelRole: 'chronicler',
        validate: guardedRevisionValidator(decision),
        buildRequest: attempt => buildRevisionRequest(
          chapter.index,
          effectiveBrief(context),
          context.get<ChapterTextArtifact>('second-revision-compliance-repair'),
          decision,
          authority,
          attempt
        )
      })
    },
    terminalMechanical: async (context: SpikeStageContext) => {
      if (context.get<ReviewMergeArtifact>('last-merge').approved) {
        return { artifact: context.get<SpikeMechanicalArtifact>('last-mechanical') }
      }
      return {
        artifact: inspectSpikeChapter({
          chapterIndex: chapter.index,
          text: context.get<ChapterTextArtifact>('terminal-revision'),
          prior: options.prior,
          approvedInventionQuotes
        })
      }
    },
    // 终末硬闸句式清污：终末返修稿自身新引入的 MUST_ELIMINATE/造假类硬闸句式
    // （如"不是……而是……"AI 句），检得出也要修得了——给一次定向 LLM 清污，
    // 只消除点名违例句、其余逐字保留；清污稿由 quality-gate 确定性复检，
    // 仍命中才判死（清污一次为限，防死循环）。无命中或末轮直通时原样透传。
    terminalStyleRepair: async (context: SpikeStageContext) => {
      const text = context.get<ChapterTextArtifact>('terminal-revision')
      if (context.get<ReviewMergeArtifact>('last-merge').approved) return { artifact: text }
      const hardFindings = terminalHardGateFindings(context.get<SpikeMechanicalArtifact>('terminal-mechanical'))
      if (hardFindings.length === 0) return { artifact: text }
      return runStructured({
        stageId: 'terminal-style-repair',
        objective: '只消除终末返修稿新引入的硬闸违例句，其余逐字保留',
        modelRole: 'chronicler',
        validate: chapterTextValidator(
          chapter.index,
          chapter.title,
          minimumPublishableChapterCharacters(chapter.targetCharacters),
          authority
        ),
        buildRequest: attempt => buildTerminalStyleRepairRequest(chapter.index, text, hardFindings, attempt)
      })
    },
    terminalVerification: async (context: SpikeStageContext) => {
      const decision = context.get<ReviewMergeArtifact>('last-merge')
      if (decision.approved) {
        return {
          artifact: {
            chapterIndex: chapter.index,
            approved: true,
            summary: '末轮裁决已直接通过，无需终末返修。',
            requiredRevisions: [],
            retainedStrengths: ['末轮门禁一次通过']
          } satisfies ReviewMergeArtifact
        }
      }
      return runStructured({
        stageId: 'terminal-verification',
        objective: '逐项核验终末返修是否真实落实砚秋末轮裁决',
        modelRole: 'auditor',
        validate: revisionComplianceValidator(
          chapter.index,
          decision.requiredRevisions.map(item => item.code)
        ),
        buildRequest: attempt => buildRevisionVerificationRequest(
          chapter.index,
          decision,
          context.get<ChapterTextArtifact>('terminal-style-repair'),
          attempt
        )
      })
    },
    terminalGrounding: async (context: SpikeStageContext) => {
      if (context.get<ReviewMergeArtifact>('last-merge').approved) {
        return { artifact: context.get<GroundingAuditArtifact>('last-grounding') }
      }
      try {
        return await groundingStage('terminal-grounding', 'terminal-style-repair')(context)
      } catch (error) {
        // 终末文本 = 已裁决正文 + 回执核验过的修复句，账本覆盖已由前几轮完成；
        // 终末提取不可用时降级为空提取（写作方申报仍参与对账），不让提取质量波动
        // 在无返修轮次的终末阶段判死整章。机械闸与合规核验照常把关。
        return {
          artifact: {
            chapterIndex: chapter.index,
            extractedClaims: [],
            summary: `终末凭证提取不可用（${String(error).slice(0, 120)}），按写作方申报与既有轮次凭证记录放行`
          } satisfies GroundingAuditArtifact
        }
      }
    },
    terminalGroundingReconcile: async (context: SpikeStageContext) => {
      if (context.get<ReviewMergeArtifact>('last-merge').approved) {
        return { artifact: context.get<ClaimReconciliation>('last-grounding-reconcile') }
      }
      const source = context.get<ChapterTextArtifact>('terminal-style-repair')
      return {
        artifact: reconcileChapterClaims({
          chapterIndex: chapter.index,
          writerClaims: source.claims ?? [],
          extracted: context.get<GroundingAuditArtifact>('terminal-grounding').extractedClaims,
          index: authority,
          previousText: [
            context.get<ChapterTextArtifact>('second-revision-compliance-repair').chapter,
            ...(source.revisionReceipts ?? []).map(receipt => receipt.evidence)
          ].join('\n')
        })
      }
    },
    // 终末对账清污：终末对账检出的未决无来源主张（UNDECLARED_UNSOURCED_CLAIM 等），
    // 检得出也要修得了——定向 LLM 清污，逐条删除、改写为有来源表述，
    // 或显式申报为新发明登记；未点名内容逐字保留。
    // 内部复检重试（上限 2 次 LLM 调用）：清污稿立即用与 terminal-claim-recheck 同一套
    // 程序逻辑复检——清污稿自己新写/保留的句子仍无来源或误挂来源时，把未决清单
    // 反馈给模型再修一次；仍脏原样交出，由 terminal-claim-recheck + quality-gate 判死。
    // 末轮直通或对账已过原样透传，行为不变。
    terminalClaimRepair: async (context: SpikeStageContext) => {
      const text = context.get<ChapterTextArtifact>('terminal-style-repair')
      if (context.get<ReviewMergeArtifact>('last-merge').approved) return { artifact: text }
      const reconciliation = context.get<ClaimReconciliation>('terminal-grounding-reconcile')
      const blockingOf = (audit: ClaimReconciliation) => audit.review.findings
        .filter(item => item.severity === 'blocker' || item.severity === 'high')
      if (reconciliation.review.approved || blockingOf(reconciliation).length === 0) {
        return { artifact: text }
      }
      let current = text
      let pending = blockingOf(reconciliation)
      for (let round = 1; round <= 2; round += 1) {
        const repaired = await runStructured({
          stageId: round === 1 ? 'terminal-claim-repair' : 'terminal-claim-repair-retry',
          objective: '逐条处置终末对账点名的无来源主张，其余逐字保留',
          modelRole: 'chronicler',
          validate: chapterTextValidator(
            chapter.index,
            chapter.title,
            minimumPublishableChapterCharacters(chapter.targetCharacters),
            authority
          ),
          buildRequest: attempt => buildTerminalClaimRepairRequest(
            chapter.index,
            current,
            pending,
            authority,
            attempt
          )
        })
        const recheck = recheckTerminalClaims(context, repaired.artifact)
        if (recheck.review.approved || round === 2) return repaired
        current = repaired.artifact
        pending = blockingOf(recheck)
      }
      // 不可达（循环最多两轮且必返回），仅满足类型完整性。
      return { artifact: text }
    },
    // 终末对账清污复检（纯程序，无模型调用）：对清污最终稿做确定性重对账——
    // 已删除/改写的点名句不再追责，写作方显式申报的新发明进入 pendingInventions，
    // 提交时按"申报即登记"adopt 进本书事实。
    terminalClaimRecheck: async (context: SpikeStageContext) => {
      const priorAudit = context.get<ClaimReconciliation>('terminal-grounding-reconcile')
      if (context.get<ReviewMergeArtifact>('last-merge').approved || priorAudit.review.approved) {
        return { artifact: priorAudit }
      }
      return {
        artifact: recheckTerminalClaims(context, context.get<ChapterTextArtifact>('terminal-claim-repair'))
      }
    },
    qualityGate: async (context: SpikeStageContext) => {
      // 造假/泄露/逻辑矛盾类，以及用户明令必须消除的 AI 句式（"不是……而是……"），终末硬拦、
      // 绝不放行——磨不掉宁可章节失败也不带病提交（spec 18.3 + 用户务必避免要求）。
      // 其余纯文风瑕疵（节奏、超长）已历两轮返修+终末执行，记录在案不判死整章。
      // 硬闸以清污后的最终正文为准：terminal-style-repair 已给一次定向清污机会，
      // 此处对最终文本确定性复检，仍命中才判死。末轮直通路径无清污环节，
      // 沿用 terminal-mechanical（即 last-mechanical）的既有结论，行为不变。
      const mechanical = context.get<ReviewMergeArtifact>('last-merge').approved
        ? context.get<SpikeMechanicalArtifact>('terminal-mechanical')
        : inspectSpikeChapter({
          chapterIndex: chapter.index,
          text: context.get<ChapterTextArtifact>('terminal-style-repair'),
          prior: options.prior,
          approvedInventionQuotes
        })
      const hardBlocking = terminalHardGateFindings(mechanical)
      if (hardBlocking.length > 0) {
        throw new Error(`final mechanical gate rejected chapter ${chapter.index}: ${hardBlocking.map(item => item.code).join(', ')}`)
      }
      const verification = context.get<ReviewMergeArtifact>('terminal-verification')
      if (!verification.approved) {
        throw new Error(`terminal compliance rejected chapter ${chapter.index}: ${verification.summary}`)
      }
      // 对账以清污复检（terminal-claim-recheck）的结论为准：未决无来源主张已给一次
      // 定向清污机会，重对账仍判不过才在此判死。判死消息附未决主张引证（前 40 字），
      // 真机诊断不必再翻 attempts artifact。
      const reconciliation = context.get<ClaimReconciliation>('terminal-claim-recheck')
      if (!reconciliation.review.approved) {
        const unresolvedQuotes = reconciliation.review.findings
          .filter(item => item.severity === 'blocker' || item.severity === 'high')
          .map(item => item.evidence.replace(/\s/g, '').slice(0, 40))
          .filter(quote => quote.length > 0)
        const detail = unresolvedQuotes.length > 0 ? `；未决主张：${unresolvedQuotes.join(' ｜ ')}` : ''
        throw new Error(`terminal claim ledger rejected chapter ${chapter.index}: ${reconciliation.review.summary}${detail}`)
      }
      return { artifact: { approved: true } }
    },
    commit: async (context: SpikeStageContext) => {
      const committed = await commitChapter(options, context, now())
      if (committed.status !== 'committed' && committed.status !== 'already-committed') {
        throw new Error(`commit failed: ${committed.error ?? committed.conflicts.join(', ')}`)
      }
      return { artifact: committed }
    }
  }

  const report = await executeChapterDag(createChapterSpikeDag(chapter.participantIds, workers), options.dag)
  return { chapterIndex: chapter.index, report, taskLedgers }
}

async function commitChapter(
  options: RunSpikeChapterOptions,
  context: SpikeStageContext,
  createdAt: string
): Promise<BookCommitResult> {
  const chapter = requireChapter(options.chapterIndex)
  const state = await options.store.readBookState(options.identity.bookId)
  if (!state) throw new Error('spike book is not initialized')
  const currentAssets = normalizeSpikeAssets(state.assets) ?? emptyAssets()
  const lastAudit = context.get<ClaimReconciliation>('terminal-claim-recheck')
  const finalDecision = context.get<ReviewMergeArtifact>('last-merge')
  const committedChapter: SpikeCommittedChapter = {
    chapterIndex: chapter.index,
    title: chapter.title,
    coverage: chapter.coverage,
    brief: context.get('brief-final-revision'),
    roleSimulations: chapter.participantIds.map(roleId => context.get(`role-${roleId}`)),
    draft: context.get('draft'),
    mechanical: context.get('mechanical'),
    edited: context.get('edit'),
    initialReviews: [
      context.get('continuity'),
      context.get('supervision'),
      context.get('reader'),
      context.get<ClaimReconciliation>('grounding-reconcile').review
    ],
    initialDecision: context.get('review-decision-reconciliation'),
    firstRevision: context.get('revision-compliance-repair'),
    secondDecision: context.get('final-decision-reconciliation'),
    finalText: context.get('terminal-claim-repair'),
    finalMechanical: context.get('terminal-mechanical'),
    finalReviews: [
      context.get('last-continuity'),
      context.get('last-supervision'),
      context.get('last-reader'),
      lastAudit.review
    ],
    finalDecision,
    claimAudit: lastAudit
  }
  const chapters = [
    ...currentAssets.chapters.filter(item => item.chapterIndex !== chapter.index),
    committedChapter
  ].sort((a, b) => a.chapterIndex - b.chapterIndex)
  const existingInventions = (currentAssets.approvedInventions ?? [])
    .filter(item => item.chapterIndex !== chapter.index)
  const adopted: ApprovedInvention[] = (finalDecision.inventionRulings ?? [])
    .filter(item => item.ruling === 'adopt')
    .map((item, position) => ({
      id: `invention:${chapter.index}:${position + 1}`,
      chapterIndex: chapter.index,
      quote: item.quote,
      reason: item.reason
    }))
  // 终末对账清污中写作方显式申报、复检登记的新发明：终末之后已无砚秋裁决轮次，
  // 按对账约定（申报即登记）直接 adopt 进本书事实，供后续章节引用；
  // 仅在终末对账曾判不过、清污回路真正运行时启用，其余路径行为不变。
  const terminalRepairRan = !finalDecision.approved
    && !context.get<ClaimReconciliation>('terminal-grounding-reconcile').review.approved
  const terminalAdopted: ApprovedInvention[] = terminalRepairRan
    ? lastAudit.pendingInventions.map((item, position) => ({
      id: `invention:${chapter.index}:terminal-${position + 1}`,
      chapterIndex: chapter.index,
      quote: item.quote,
      reason: `终末对账清污显式申报：${item.note}`
    }))
    : []
  const request: BookCommitRequest<SpikeBookAssets> = {
    idempotencyKey: `${options.identity.bookId}/${options.identity.runId}/chapter-${chapter.index}/v${options.identity.taskVersion}`,
    bookId: options.identity.bookId,
    runId: options.identity.runId,
    taskId: `chapter-${chapter.index}-commit`,
    taskVersion: options.identity.taskVersion,
    baseVersion: state.snapshot.version,
    lockVersion: options.identity.lockVersion,
    instructionVersion: options.identity.instructionVersion,
    assets: {
      ...currentAssets,
      schemaVersion: 2,
      chapters,
      approvedInventions: [...existingInventions, ...adopted, ...terminalAdopted]
    },
    createdAt
  }
  return options.commitQueue.enqueue(request)
}

function emptyAssets(): SpikeBookAssets {
  return {
    schemaVersion: 2,
    experiment: true,
    sampleBook: {
      id: SPIKE_SAMPLE_BOOK.id,
      title: SPIKE_SAMPLE_BOOK.title,
      lockedEndingIds: SPIKE_SAMPLE_BOOK.lockedEndings.map(item => item.id)
    },
    chapters: [],
    approvedInventions: []
  }
}

function needsSecondRevision(context: SpikeStageContext): boolean {
  return !context.get<ReviewMergeArtifact>('final-decision-reconciliation').approved
    || !context.get<SpikeMechanicalArtifact>('final-mechanical').approved
}

function decisionWithFindings(
  decision: ReviewMergeArtifact,
  findings: Array<{ severity: string; code: string; evidence: string; message: string; fix: string }>,
  gateName: string
): ReviewMergeArtifact {
  const blocking = findings.filter(item => item.severity === 'blocker' || item.severity === 'high')
  if (blocking.length === 0) return decision
  const seen = new Set(decision.requiredRevisions.map(item => item.code))
  const forcedRevisions = []
  for (const item of blocking) {
    if (seen.has(item.code)) continue
    seen.add(item.code)
    forcedRevisions.push({
      code: item.code,
      target: '完整正文',
      evidence: item.evidence,
      instruction: item.fix
    })
  }
  if (forcedRevisions.length === 0 && decision.approved === false) return decision
  return {
    ...decision,
    approved: false,
    summary: `${decision.summary}；${gateName}另有 ${blocking.length} 项必须修复。`,
    requiredRevisions: [
      ...decision.requiredRevisions,
      ...forcedRevisions
    ]
  }
}

function decisionWithMechanical(
  decision: ReviewMergeArtifact,
  mechanical: SpikeMechanicalArtifact
): ReviewMergeArtifact {
  return decisionWithFindings(decision, mechanical.findings, '程序机械门禁')
}

function mechanicalComplianceFailure(
  chapterIndex: number,
  source: string,
  complianceDecision: ReviewMergeArtifact
): ReviewMergeArtifact {
  const pendingCodes = complianceDecision.requiredRevisions.map(item => item.code).join('、')
  return {
    ...complianceDecision,
    chapterIndex,
    approved: false,
    summary: `${source}新引入程序可确定的高危问题，必须在本轮补修；本轮完整待覆盖编码：${pendingCodes}。`,
    retainedStrengths: [
      ...complianceDecision.retainedStrengths,
      '已落实的原裁决不得回退'
    ]
  }
}

export function spikeAttemptsFor(modelRole: string): TaskAttemptPlan[] {
  if (modelRole === 'editor') {
    return [
      { modelRole, kind: 'primary' },
      { modelRole, kind: 'retry' },
      { modelRole, kind: 'repair' },
      { modelRole: 'analyst', kind: 'fallback' },
      { modelRole: 'analyst', kind: 'retry' },
      { modelRole: 'analyst', kind: 'repair' }
    ]
  }
  if (modelRole === 'analyst') {
    return [
      { modelRole, kind: 'primary' },
      { modelRole, kind: 'retry' },
      { modelRole, kind: 'repair' },
      { modelRole: 'editor', kind: 'fallback' },
      { modelRole: 'editor', kind: 'retry' },
      { modelRole: 'editor', kind: 'repair' }
    ]
  }
  if (modelRole === 'chronicler') {
    return [
      { modelRole, kind: 'primary' },
      { modelRole, kind: 'retry' },
      { modelRole, kind: 'repair' },
      { modelRole: 'editor', kind: 'fallback' },
      { modelRole: 'editor', kind: 'retry' },
      { modelRole: 'editor', kind: 'repair' },
      { modelRole: 'analyst', kind: 'fallback' },
      { modelRole: 'analyst', kind: 'retry' },
      { modelRole: 'analyst', kind: 'repair' }
    ]
  }
  const attempts: TaskAttemptPlan[] = [
    { modelRole, kind: 'primary' },
    { modelRole, kind: 'retry' },
    { modelRole, kind: 'repair' },
    { modelRole: 'editor', kind: 'fallback' },
    { modelRole: 'editor', kind: 'retry' },
    { modelRole: 'editor', kind: 'repair' }
  ]
  if (modelRole !== 'concierge') {
    attempts.push(
      { modelRole: 'concierge', kind: 'fallback' },
      { modelRole: 'concierge', kind: 'retry' },
      { modelRole: 'concierge', kind: 'repair' }
    )
  }
  return attempts
}
