import { describe, expect, it } from 'vitest'
import { BookCommitQueue } from '@/runtime/books/bookCommitQueue'
import { SubagentTaskRuntime } from '@/runtime/subagents/taskRuntime'
import type { SubagentStreamRequest } from '@/runtime/subagents/vueStreamClient'
import { runSpikeChapter, spikeAttemptsFor, type SpikeBookAssets } from './spikeChapterRunner'
import { SPIKE_SAMPLE_BOOK, briefForbiddenMarkers, buildChapterCharacterBoundaries, buildRoleKnowledgePacket, requireChapter } from './spikeSample'
import { SpikeBookCommitStore, type SpikeFileStorage } from './spikeBookCommitStore'

class MemoryFiles implements SpikeFileStorage {
  readonly data = new Map<string, string>()
  async read(path: string) { return this.data.get(path) ?? null }
  async write(path: string, content: string) { this.data.set(path, content) }
}

function prose(): string {
  return Array.from({ length: 36 }, (_, index) => [
    `观察记录${index + 1}：林砚把一片薄锈扫进纸袋。窗外的早点摊刚掀开蒸笼，他在标签上记下时间。`,
    `复核记录${index + 1}：钥匙齿间还留着潮气。他换了角度看光泽，没有急着给这种变化找名字。`
  ].join('\n\n')).join('\n\n')
}

function requiredRevisionCodes(prompt: string): string[] {
  const start = prompt.indexOf('【砚秋裁决】')
  const end = [
    prompt.indexOf('【返修合规核验】', start),
    prompt.indexOf('【当前正文】', start)
  ].filter(index => index >= 0).sort((left, right) => left - right)[0] ?? -1
  if (start < 0 || end < 0) return []
  return [...prompt.slice(start, end).matchAll(/"code":\s*"([^"]+)"/g)]
    .map(match => match[1])
}

function originalRevisionCodes(prompt: string): string[] {
  const start = prompt.indexOf('【原始砚秋裁决】')
  const end = prompt.indexOf('【待验收返修正文】', start)
  if (start < 0 || end < 0) return []
  return [...prompt.slice(start, end).matchAll(/"code":\s*"([^"]+)"/g)]
    .map(match => match[1])
}

const INVENTION_QUOTE = '窗外的早点摊刚掀开蒸笼'
const UNSOURCED_QUOTE = '钥匙齿间还留着潮气'
const TERMINAL_CLAIM_SENTENCE = '旧客运站停运三年了，雨棚下的站牌还挂着。'
const TERMINAL_CLAIM_QUOTE = '旧客运站停运三年了'
// 数据驱动的未登场角色名（不写死具体人物）：样书中首个登场章晚于第 1 章的角色
const LATER_ROLE_NAME = SPIKE_SAMPLE_BOOK.characters
  .map(character => character.name)
  .find(name => briefForbiddenMarkers(1).includes(name))!
// 数据驱动的锁定事实标记（永不向读者揭晓的谜底类）
const LOCKED_FACT_MARKER = briefForbiddenMarkers(1)
  .find(marker => !SPIKE_SAMPLE_BOOK.characters.some(character => character.name === marker))!

function responseFor(
  request: SubagentStreamRequest,
  finalRejected: boolean,
  mergeCalls: { value: number },
  preflightNeedsCorrection: boolean,
  preflightCalls: { value: number },
  preflightStaysRejected: boolean,
  initialRejected: boolean,
  revisionTextMechanicalFailure: boolean,
  revisionCalls: { value: number },
  preflightArbitrationRejected: boolean,
  firstRevisionReceiptIncomplete: boolean,
  preflightArbitrationRejectOnce: boolean,
  preflightArbitrationCalls: { value: number },
  revisionComplianceRejectOnce: boolean,
  revisionComplianceCalls: { value: number },
  decisionVerificationRejectOnce: boolean,
  decisionVerificationCalls: { value: number },
  groundingUnsourcedOnce: boolean,
  groundingCalls: { value: number },
  writerDeclaresInvention: boolean,
  inventionRulingRemove: boolean,
  terminalIntroducesContrast: boolean,
  styleRepairStaysDirty: boolean,
  terminalIntroducesClaim: boolean,
  claimRepairStaysDirty: boolean,
  claimRepairDeclaresInvention: boolean,
  claimRepairBadSourceOnce: boolean,
  claimRepairCalls: { value: number },
  mergeInstructionLeakOnce: boolean,
  revisionTextLeakOnce: boolean,
  draftTextLeakOnce: boolean,
  draftCalls: { value: number },
  mergeDeliberationLeak: boolean,
  reconciliationDodgesRulingsOnce: boolean,
  reconciliationCalls: { value: number }
) {
  const system = request.system
  const prompt = request.messages[0].content
  const chapter = requireChapter(1)
  if (system.includes('听雪庐凭证官')) {
    groundingCalls.value += 1
    const unsourced = groundingUnsourcedOnce && groundingCalls.value === 1
    // 终末凭证提取（本场景第 4 次凭证调用）从终末返修稿新句中提取到无来源主张
    const terminalUnsourced = terminalIntroducesClaim && groundingCalls.value === 4
    return {
      chapterIndex: 1,
      extractedClaims: unsourced || terminalUnsourced ? [{
        quote: terminalUnsourced ? TERMINAL_CLAIM_QUOTE : UNSOURCED_QUOTE,
        category: 'object-origin',
        verdict: 'unsourced',
        sourceRefs: [],
        note: '权威来源中没有该细节'
      }] : [],
      summary: unsourced || terminalUnsourced ? '发现一处无来源主张' : '正文具体主张均有权威来源'
    }
  }
  if (system.includes('谋篇师')) {
    return {
      chapterIndex: 1,
      globalPosition: '开篇立证与异常入场',
      foreshadowActions: ['保留异常表象']
    }
  }
  if (system.includes('严格限知的角色侍从')) {
    const roleId = chapter.participantIds.find(id => prompt.includes(`"roleId": "${id}"`))!
    const packet = buildRoleKnowledgePacket(roleId, 1)
    return {
      chapterIndex: 1,
      roleId,
      immediateGoal: packet.enduringGoal,
      emotion: '警惕但克制',
      knowledgeRefsUsed: [packet.knowledgeItems[0].ref],
      unknownsPreserved: ['异常原因'],
      actions: [{ action: '留下物证', motive: '需要可复查证据', trigger: '看见异常锈迹', expectedConsequence: '稍后能够对照' }],
      unacceptableActions: ['凭空猜中隐藏机制'],
      dialogueIntent: '确认对方掌握的事实'
    }
  }
  if (system.includes('独立裁决核验侍从')) {
    decisionVerificationCalls.value += 1
    const rejected = decisionVerificationRejectOnce && decisionVerificationCalls.value === 1
    return {
      chapterIndex: 1,
      approved: !rejected,
      summary: rejected ? '裁决指令削弱了章级契约' : '裁决完整覆盖有效问题且未削弱章级契约',
      requiredRevisions: rejected ? [{
        code: 'DECISION_CONFLICT_FORESHADOW',
        target: '原裁决',
        evidence: '原裁决要求弱化明确伏笔',
        instruction: '恢复 Brief 的可观察信号'
      }] : []
    }
  }
  if (system.includes('返修合规核验')) {
    revisionComplianceCalls.value += 1
    const codes = originalRevisionCodes(prompt)
    const rejected = revisionComplianceRejectOnce && revisionComplianceCalls.value === 1
    return {
      chapterIndex: 1,
      approved: !rejected,
      summary: rejected ? '回执存在但正文尚未完整落实原裁决' : '原始砚秋裁决均已在正文中落实',
      requiredRevisions: rejected ? [{
        code: codes[0],
        target: '异常解释',
        evidence: '正文仍保留越界解释',
        instruction: '严格按原裁决删除越界解释'
      }] : [],
      retainedStrengths: ['已落实的裁决不得回退']
    }
  }
  if (system.includes('听雪庐史官') || system.includes('听雪庐校书')) {
    const isStyleRepair = system.includes('听雪庐史官') && prompt.includes('【硬闸违例句】')
    const isClaimRepair = system.includes('听雪庐史官') && prompt.includes('【未决无来源主张】')
    if (isClaimRepair) claimRepairCalls.value += 1
    const isRevision = system.includes('听雪庐史官') && prompt.includes('【砚秋裁决】')
    if (isRevision) revisionCalls.value += 1
    const isDraft = system.includes('听雪庐史官') && !isRevision && !isStyleRepair && !isClaimRepair
    if (isDraft) draftCalls.value += 1
    // 终末返修（本场景第 2 次返修调用）新引入"不是……而是……"硬闸句式；
    // 清污 stub 默认逐字保留其余正文、只删违例句，styleRepairStaysDirty 时故意清不干净。
    const contrastText = `${prose()}\n\n他不是命运的旁观者，而是亲手记下锈色的人。`
    // 终末返修（同为第 2 次返修调用）新引入无来源主张句，供终末对账清污回路处置。
    const claimText = `${prose()}\n\n${TERMINAL_CLAIM_SENTENCE}`
    const chapterText = isDraft && draftTextLeakOnce && draftCalls.value === 1
      // 初稿模型自己把未登场角色写进正文
      ? `${prose()}\n\n他出门前给${LATER_ROLE_NAME}打了电话，问客运站现状。`
      : isClaimRepair
      // 对账清污 stub：默认删除点名句；claimRepairStaysDirty 故意原样保留（未申报），
      // claimRepairDeclaresInvention 保留该句并在下方 claims 中显式申报为新发明，
      // claimRepairBadSourceOnce 第一次误挂相近来源、被内部复检打回后第二次改为申报。
      ? (claimRepairStaysDirty || claimRepairDeclaresInvention || claimRepairBadSourceOnce ? claimText : prose())
      : isStyleRepair
        ? (styleRepairStaysDirty ? contrastText : prose())
        : isRevision && revisionTextMechanicalFailure && revisionCalls.value === 1
          ? `${prose()}\n\n他像处理器一样精确计算锈层。`
          : isRevision && terminalIntroducesContrast && revisionCalls.value === 2
            ? contrastText
            : isRevision && terminalIntroducesClaim && revisionCalls.value === 2
              ? claimText
              : isRevision && revisionTextLeakOnce && revisionCalls.value === 1
                // 返修模型自己把未登场角色写进正文（裁决本身干净）
                ? `${prose()}\n\n他出门前给${LATER_ROLE_NAME}打了电话，问客运站现状。`
                : prose()
    return {
      chapterIndex: 1,
      title: chapter.title,
      chapter: chapterText,
      summary: '林砚确认钥匙在一夜之间重新生锈，并留下可复查的锈样。',
      changes: ['保存锈样', '决定核对旧照片'],
      claims: isClaimRepair && claimRepairDeclaresInvention ? [{
        quote: TERMINAL_CLAIM_QUOTE,
        category: 'object-origin',
        sourceRefs: [],
        newInvention: true
      }] : isClaimRepair && claimRepairBadSourceOnce ? (
        claimRepairCalls.value === 1 ? [{
          // 第一次清污：把无来源细节误挂到相近来源（对账逐字核对，挂靠不成立）
          quote: TERMINAL_CLAIM_QUOTE,
          category: 'object-origin',
          sourceRefs: ['premise']
        }] : [{
          // 第二次清污：按内部复检反馈改为显式申报新发明
          quote: TERMINAL_CLAIM_QUOTE,
          category: 'object-origin',
          sourceRefs: [],
          newInvention: true
        }]
      ) : (writerDeclaresInvention && system.includes('听雪庐校书')) ? [{
        quote: INVENTION_QUOTE,
        category: 'object-origin',
        sourceRefs: [],
        newInvention: true
      }] : [],
      ...(isRevision ? {
        revisionReceipts: (
          firstRevisionReceiptIncomplete && revisionCalls.value === 1
            ? []
            : requiredRevisionCodes(prompt).map(code => ({
              code,
              applied: true,
              evidence: '正文已按裁决保留锈迹表象并限制解释'
            }))
        )
      } : {})
    }
  }
  if (system.includes('你是砚秋')) {
    if (prompt.includes('【写前预检与复检】')) {
      preflightArbitrationCalls.value += 1
      const rejected = preflightArbitrationRejected
        || (preflightArbitrationRejectOnce && preflightArbitrationCalls.value === 1)
      return {
        chapterIndex: 1,
        approved: !rejected,
        summary: rejected ? '纠偏后仍有真实泄密' : '复检意见只是未发生的假设风险',
        requiredRevisions: rejected ? [{
          code: 'PREFLIGHT_LEAK',
          target: '公开线索',
          evidence: 'Brief 明确要求公开禁揭事实',
          instruction: '删除公开要求'
        }] : [],
        retainedStrengths: ['私有知识与公开表达已区分']
      }
    }
    mergeCalls.value += 1
    // 裁决重议（review-decision-reconciliation）调用：与首轮汇合用同一 stub 分支，
    // 以 prompt 中的【裁决核验意见】区分
    const isDecisionReconciliation = prompt.includes('【裁决核验意见】')
    if (isDecisionReconciliation) reconciliationCalls.value += 1
    // 砚秋把自己的全局知识写进返修指令（真机泄露通道：裁决层注入）
    const instructionLeaks = mergeInstructionLeakOnce && mergeCalls.value === 1
    const approved = !instructionLeaks
      && !(initialRejected && mergeCalls.value === 1)
      && !(finalRejected && mergeCalls.value >= 2)
    return {
      chapterIndex: 1,
      approved,
      summary: approved ? '证据、人物行为和信息边界均可提交' : '返修后仍有信息边界风险',
      // 她的思考触及锁定谜底（表达层）：按设计允许，只有指令/登记文本被闸
      ...(mergeDeliberationLeak ? {
        deliberation: `小女子心知这章绕不开${LOCKED_FACT_MARKER}，但写进指令的只能是本章能公开的话。`
      } : {}),
      requiredRevisions: approved ? [] : [{
        code: 'KNOWLEDGE_BOUNDARY',
        target: '异常解释',
        evidence: '解释超出本章证据',
        instruction: instructionLeaks
          ? `例如林砚在出门前给${LATER_ROLE_NAME}打电话询问客运站现状`
          : '只保留锈迹表象'
      }],
      retainedStrengths: ['物证链清楚'],
      ...(prompt.includes('【待裁新发明】') ? {
        inventionRulings: reconciliationDodgesRulingsOnce && isDecisionReconciliation && reconciliationCalls.value === 1
          // 踢皮球：pendingInventions 非空却一条都不裁（真机 review-decision-reconciliation 全灭形态）
          ? []
          : [{
            quote: INVENTION_QUOTE,
            ruling: inventionRulingRemove ? 'remove' : 'adopt',
            reason: inventionRulingRemove ? '反向固化布景细节' : '无害且有生活质感'
          }]
      } : {})
    }
  }
  const dimension = prompt.includes('"dimension": "preflight"')
    ? 'preflight'
    : prompt.includes('"dimension": "continuity"')
      ? 'continuity'
      : prompt.includes('"dimension": "reader"')
        ? 'reader'
        : prompt.includes('"dimension": "grounding"') ? 'grounding' : 'supervision'
  if (dimension === 'preflight') preflightCalls.value += 1
  const preflightRejected = dimension === 'preflight'
    && preflightNeedsCorrection
    && (preflightCalls.value === 1 || preflightStaysRejected)
  return {
    chapterIndex: 1,
    dimension,
    approved: !preflightRejected,
    summary: preflightRejected ? '发现提前公开的未来线索' : '未发现阻断问题',
    findings: preflightRejected ? [{
      severity: 'high',
      code: 'future-clue',
      evidence: 'foreshadowActions[0]: 提前出现未来日期戳',
      message: '本章不得公开',
      fix: '删除新增日期戳'
    }] : [],
    requiredRevisions: preflightRejected ? ['从 foreshadowActions 删除新增日期戳'] : [],
    globalImpact: '不改变锁定终局，后续可继续推进'
  }
}

async function setup(
  finalRejected = false,
  preflightNeedsCorrection = false,
  preflightStaysRejected = false,
  initialRejected = false,
  revisionTextMechanicalFailure = false,
  preflightArbitrationRejected = false,
  firstRevisionReceiptIncomplete = false,
  preflightArbitrationRejectOnce = false,
  revisionComplianceRejectOnce = false,
  decisionVerificationRejectOnce = false,
  groundingUnsourcedOnce = false,
  writerDeclaresInvention = false,
  inventionRulingRemove = false,
  terminalIntroducesContrast = false,
  styleRepairStaysDirty = false,
  terminalIntroducesClaim = false,
  claimRepairStaysDirty = false,
  claimRepairDeclaresInvention = false,
  claimRepairBadSourceOnce = false,
  mergeInstructionLeakOnce = false,
  revisionTextLeakOnce = false,
  draftTextLeakOnce = false,
  mergeDeliberationLeak = false,
  reconciliationDodgesRulingsOnce = false
) {
  const files = new MemoryFiles()
  const store = new SpikeBookCommitStore<SpikeBookAssets>(files)
  const identity = {
    bookId: 'slice-05-sample',
    runId: 'run-1',
    batchId: 'batch-1',
    taskVersion: 1,
    lockVersion: 1,
    instructionVersion: 1
  }
  await store.initializeBook({
    bookId: identity.bookId,
    activeRunId: identity.runId,
    version: 0,
    lockVersion: identity.lockVersion,
    instructionVersion: identity.instructionVersion
  })
  const invocations: SubagentStreamRequest[] = []
  const mergeCalls = { value: 0 }
  const preflightCalls = { value: 0 }
  const revisionCalls = { value: 0 }
  const preflightArbitrationCalls = { value: 0 }
  const revisionComplianceCalls = { value: 0 }
  const decisionVerificationCalls = { value: 0 }
  const groundingCalls = { value: 0 }
  const claimRepairCalls = { value: 0 }
  const draftCalls = { value: 0 }
  const reconciliationCalls = { value: 0 }
  const runtime = new SubagentTaskRuntime<SubagentStreamRequest>({
    createStreamClient: () => ({
      invoke: async (_role, request) => {
        invocations.push(request)
        return {
          success: true,
          content: JSON.stringify(responseFor(
            request,
            finalRejected,
            mergeCalls,
            preflightNeedsCorrection,
            preflightCalls,
            preflightStaysRejected,
            initialRejected,
            revisionTextMechanicalFailure,
            revisionCalls,
            preflightArbitrationRejected,
            firstRevisionReceiptIncomplete,
            preflightArbitrationRejectOnce,
            preflightArbitrationCalls,
            revisionComplianceRejectOnce,
            revisionComplianceCalls,
            decisionVerificationRejectOnce,
            decisionVerificationCalls,
            groundingUnsourcedOnce,
            groundingCalls,
            writerDeclaresInvention,
            inventionRulingRemove,
            terminalIntroducesContrast,
            styleRepairStaysDirty,
            terminalIntroducesClaim,
            claimRepairStaysDirty,
            claimRepairDeclaresInvention,
            claimRepairBadSourceOnce,
            claimRepairCalls,
            mergeInstructionLeakOnce,
            revisionTextLeakOnce,
            draftTextLeakOnce,
            draftCalls,
            mergeDeliberationLeak,
            reconciliationDodgesRulingsOnce,
            reconciliationCalls
          )),
          usage: { prompt_tokens: 10, completion_tokens: 5 },
          firstTokenMs: 25
        }
      },
      cancel: async () => undefined
    })
  })
  const result = await runSpikeChapter({
    chapterIndex: 1,
    identity,
    prior: [],
    runtime,
    store,
    commitQueue: new BookCommitQueue(store),
    dag: { maxConcurrency: 6 }
  })
  return { result, state: await store.readBookState(identity.bookId), invocations }
}

describe('runSpikeChapter', () => {
  it('校书链兜底走 analyst（M2.7），全文任务不再交给 M3 打头阵', () => {
    expect(spikeAttemptsFor('editor')).toEqual([
      { modelRole: 'editor', kind: 'primary' },
      { modelRole: 'editor', kind: 'retry' },
      { modelRole: 'editor', kind: 'repair' },
      { modelRole: 'analyst', kind: 'fallback' },
      { modelRole: 'analyst', kind: 'retry' },
      { modelRole: 'analyst', kind: 'repair' }
    ])
  })

  it('DeepSeek 与 M2.7 都未通过时仍可交给砚秋 M3 独立兜底', () => {
    expect(spikeAttemptsFor('planner')).toEqual([
      { modelRole: 'planner', kind: 'primary' },
      { modelRole: 'planner', kind: 'retry' },
      { modelRole: 'planner', kind: 'repair' },
      { modelRole: 'editor', kind: 'fallback' },
      { modelRole: 'editor', kind: 'retry' },
      { modelRole: 'editor', kind: 'repair' },
      { modelRole: 'concierge', kind: 'fallback' },
      { modelRole: 'concierge', kind: 'retry' },
      { modelRole: 'concierge', kind: 'repair' }
    ])
  })

  it('史官全文任务的兜底链只走 M2.7 岗位，不进 M3', () => {
    expect(spikeAttemptsFor('chronicler')).toEqual([
      { modelRole: 'chronicler', kind: 'primary' },
      { modelRole: 'chronicler', kind: 'retry' },
      { modelRole: 'chronicler', kind: 'repair' },
      { modelRole: 'editor', kind: 'fallback' },
      { modelRole: 'editor', kind: 'retry' },
      { modelRole: 'editor', kind: 'repair' },
      { modelRole: 'analyst', kind: 'fallback' },
      { modelRole: 'analyst', kind: 'retry' },
      { modelRole: 'analyst', kind: 'repair' }
    ])
  })

  it('执行完整侍从链路并只在最终门禁通过后原子提交', async () => {
    const { result, state, invocations } = await setup()

    expect(
      result.report.status,
      JSON.stringify(result.report.stages.filter(stage => stage.status === 'failed'), null, 2)
    ).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'final-continuity')?.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'final-supervision')?.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'final-grounding')?.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'final-merge')?.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'last-merge')?.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'quality-gate')?.status).toBe('completed')
    expect(state?.snapshot.version).toBe(1)
    expect(state?.assets?.chapters).toHaveLength(1)
    expect(state?.assets?.chapters[0].finalDecision.approved).toBe(true)
    expect(state?.assets?.chapters[0].initialReviews.map(item => item.dimension)).toContain('grounding')
    expect(state?.assets?.chapters[0].finalReviews.map(item => item.dimension)).toContain('grounding')
    expect(state?.assets?.chapters[0].brief).toMatchObject({
      title: requireChapter(1).title,
      objective: requireChapter(1).objective,
      mustHappen: requireChapter(1).mustHappen,
      globalPosition: '开篇立证与异常入场'
    })
    expect(state?.assets?.chapters[0].brief.characterBoundaries).toEqual(buildChapterCharacterBoundaries(1))
    expect(Object.keys(result.taskLedgers)).toEqual(expect.arrayContaining([
      'brief', 'preflight', 'draft', 'edit', 'continuity', 'supervision',
      'reader', 'grounding',
      'review-merge', 'review-decision-verification',
      'final-continuity', 'final-supervision', 'final-reader', 'final-grounding', 'final-merge',
      'final-decision-verification'
    ]))
    expect(result.report.stages.find(item => item.id === 'review-decision-reconciliation')?.attemptCount).toBeUndefined()
    expect(result.report.stages.find(item => item.id === 'final-decision-reconciliation')?.attemptCount).toBeUndefined()
    expect(invocations.every(request => request.transportRetries === 1)).toBe(true)
    expect(result.report.totals.inputTokens).toBeGreaterThan(0)
  })

  it('砚秋末轮拒绝时进入终末执行回路：返修单被执行并经确定性验证后提交', async () => {
    const { result, state } = await setup(true)

    expect(result.report.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'last-merge')?.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'terminal-revision')?.attemptCount).toBe(1)
    expect(result.report.stages.find(item => item.id === 'terminal-verification')?.attemptCount).toBe(1)
    expect(result.report.stages.find(item => item.id === 'quality-gate')?.status).toBe('completed')
    expect(state?.snapshot.version).toBe(1)
    expect(state?.assets?.chapters[0].finalDecision.approved).toBe(false)
    expect(state?.assets?.chapters[0].finalText.revisionReceipts?.map(item => item.code))
      .toContain('KNOWLEDGE_BOUNDARY')
  })

  it('首次写前预检拒绝时只纠偏 Brief 并在复检通过后继续', async () => {
    const { result, state, invocations } = await setup(false, true)

    expect(result.report.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'brief-revision')?.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'preflight-recheck')?.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'preflight-gate')?.status).toBe('completed')
    expect(Object.keys(result.taskLedgers)).toEqual(expect.arrayContaining([
      'preflight', 'brief-revision', 'preflight-recheck'
    ]))
    expect(invocations.some(request => request.system.includes('可变字段补丁'))).toBe(true)
    expect(state?.snapshot.version).toBe(1)
  })

  it('写前仲裁始终拒绝时进入终末执行：替换指令被落实并经确定性验证后放行', async () => {
    const { result, state } = await setup(false, true, true, false, false, true)

    expect(result.report.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'preflight-recheck')?.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'preflight-terminal-revision')?.attemptCount).toBe(1)
    expect(result.report.stages.find(item => item.id === 'preflight-gate')?.status).toBe('completed')
    expect(state?.snapshot.version).toBe(1)
  })

  it('序监只提出假设性泄密时由砚秋仲裁放行', async () => {
    const { result, state } = await setup(false, true, true)

    expect(result.report.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'preflight-arbitration')?.attemptCount).toBe(1)
    expect(result.report.artifacts['preflight-arbitration']).toMatchObject({ approved: true })
    expect(result.report.stages.find(item => item.id === 'preflight-gate')?.status).toBe('completed')
    expect(state?.snapshot.version).toBe(1)
  })

  it('复检发现新问题时允许一次砚秋驱动的最终 Brief 纠偏', async () => {
    const { result, state } = await setup(
      false,
      true,
      true,
      false,
      false,
      false,
      false,
      true
    )

    expect(result.report.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'preflight-arbitration')?.attemptCount).toBe(1)
    expect(result.report.stages.find(item => item.id === 'brief-final-revision')?.attemptCount).toBe(1)
    expect(result.report.stages.find(item => item.id === 'preflight-final-recheck')?.attemptCount).toBe(1)
    expect(result.report.stages.find(item => item.id === 'preflight-final-arbitration')?.attemptCount).toBe(1)
    expect(result.report.artifacts['preflight-final-arbitration']).toMatchObject({ approved: true })
    expect(state?.snapshot.version).toBe(1)
  })

  it('首轮返修新引入文风类高危时走定向补修而非任务级重做，并最终提交', async () => {
    const { result, state, invocations } = await setup(false, false, false, true, true)

    expect(result.report.status).toBe('completed')
    // 文风类不再整件否决单次尝试：revision 一次产出，机械闸抓到后走 compliance-repair。
    expect(result.report.stages.find(item => item.id === 'revision')?.attemptCount).toBe(1)
    expect(result.report.artifacts['revision-mechanical']).toMatchObject({ approved: false })
    expect(result.report.stages.find(item => item.id === 'revision-compliance-repair')?.attemptCount).toBe(1)
    expect(result.report.artifacts['final-mechanical']).toMatchObject({ approved: true })
    expect(invocations.some(request => request.messages[0].content.includes('COMPUTER_METAPHOR'))).toBe(true)
    expect(state?.snapshot.version).toBe(1)
  })

  it('末轮返修新引入文风类高危时经补修与终末回路兜底后提交', async () => {
    const { result, state } = await setup(true, false, false, false, true)

    expect(result.report.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'quality-gate')?.status).toBe('completed')
    expect(state?.snapshot.version).toBe(1)
  })

  it('终末返修新引入 MUST_ELIMINATE 句式时触发一次定向清污，干净后放行提交', async () => {
    const { result, state, invocations } = await setup(
      true, false, false, false, false, false, false, false, false, false,
      false, false, false, true
    )

    expect(
      result.report.status,
      JSON.stringify(result.report.stages.filter(stage => stage.status === 'failed'), null, 2)
    ).toBe('completed')
    // terminal-mechanical 检出 AI_CONTRAST_FRAME 后，清污回路恰好调用一次模型
    expect(result.report.stages.find(item => item.id === 'terminal-style-repair')?.attemptCount).toBe(1)
    const repairs = invocations.filter(request => request.messages[0].content.includes('【硬闸违例句】'))
    expect(repairs).toHaveLength(1)
    expect(repairs[0].messages[0].content).toContain('AI_CONTRAST_FRAME')
    expect(repairs[0].messages[0].content).toContain('不是命运的旁观者')
    // 下游消费的是清污后正文：合规核验、质量门禁与提交全部走新文本
    expect(result.report.stages.find(item => item.id === 'terminal-verification')?.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'quality-gate')?.status).toBe('completed')
    expect(state?.assets?.chapters[0].finalText.chapter).not.toContain('不是命运的旁观者')
    expect(state?.snapshot.version).toBe(1)
  })

  it('终末清污后仍命中硬闸句式时由 quality-gate 判死且不提交', async () => {
    const { result, state, invocations } = await setup(
      true, false, false, false, false, false, false, false, false, false,
      false, false, false, true, true
    )

    expect(result.report.status).toBe('failed')
    // 清污一次为限：模型只被调用一次，复检仍脏即交 quality-gate 判死
    expect(result.report.stages.find(item => item.id === 'terminal-style-repair')?.attemptCount).toBe(1)
    expect(invocations.filter(request => request.messages[0].content.includes('【硬闸违例句】'))).toHaveLength(1)
    const gate = result.report.stages.find(item => item.id === 'quality-gate')
    expect(gate?.status).toBe('failed')
    expect(gate?.error).toContain('final mechanical gate rejected chapter 1')
    expect(gate?.error).toContain('AI_CONTRAST_FRAME')
    expect(result.report.stages.find(item => item.id === 'commit')?.status).toBe('skipped')
    expect(state?.snapshot.version).toBe(0)
    expect(state?.assets).toBeNull()
  })

  it('终末对账检出无来源主张时触发一次对账清污，对账过后放行提交', async () => {
    const { result, state, invocations } = await setup(
      true, false, false, false, false, false, false, false, false, false,
      false, false, false, false, false, true
    )

    expect(
      result.report.status,
      JSON.stringify(result.report.stages.filter(stage => stage.status === 'failed'), null, 2)
    ).toBe('completed')
    // terminal-grounding-reconcile 检出未决无来源主张后，清污回路恰好调用一次模型
    expect(result.report.artifacts['terminal-grounding-reconcile']).toMatchObject({
      review: { approved: false }
    })
    expect(result.report.stages.find(item => item.id === 'terminal-claim-repair')?.attemptCount).toBe(1)
    const repairs = invocations.filter(request => request.messages[0].content.includes('【未决无来源主张】'))
    expect(repairs).toHaveLength(1)
    expect(repairs[0].messages[0].content).toContain('UNDECLARED_UNSOURCED_CLAIM')
    expect(repairs[0].messages[0].content).toContain(TERMINAL_CLAIM_QUOTE)
    // 清污稿重对账通过，下游消费清污后正文
    expect(result.report.artifacts['terminal-claim-recheck']).toMatchObject({
      review: { approved: true }
    })
    expect(result.report.stages.find(item => item.id === 'quality-gate')?.status).toBe('completed')
    expect(state?.assets?.chapters[0].finalText.chapter).not.toContain(TERMINAL_CLAIM_QUOTE)
    expect(state?.assets?.approvedInventions).toEqual([])
    expect(state?.snapshot.version).toBe(1)
  })

  it('终末对账清污显式申报新发明时登记 adopt 进本书事实', async () => {
    const { result, state } = await setup(
      true, false, false, false, false, false, false, false, false, false,
      false, false, false, false, false, true, false, true
    )

    expect(result.report.status).toBe('completed')
    expect(result.report.artifacts['terminal-claim-recheck']).toMatchObject({
      review: { approved: true },
      pendingInventions: [{ quote: TERMINAL_CLAIM_QUOTE }]
    })
    expect(result.report.stages.find(item => item.id === 'quality-gate')?.status).toBe('completed')
    // 申报的新发明保留在终稿，并按"申报即登记"adopt 进 approvedInventions 供后续章节引用
    expect(state?.assets?.chapters[0].finalText.chapter).toContain(TERMINAL_CLAIM_QUOTE)
    expect(state?.assets?.approvedInventions).toEqual([{
      id: 'invention:1:terminal-1',
      chapterIndex: 1,
      quote: TERMINAL_CLAIM_QUOTE,
      reason: '终末对账清污显式申报：写作方申报的新发明'
    }])
    expect(state?.snapshot.version).toBe(1)
  })

  it('清污稿误挂相近来源时内部复检当场打回，第二次改为申报后放行', async () => {
    const { result, state, invocations } = await setup(
      true, false, false, false, false, false, false, false, false, false,
      false, false, false, false, false, true, false, false, true
    )

    expect(
      result.report.status,
      JSON.stringify(result.report.stages.filter(stage => stage.status === 'failed'), null, 2)
    ).toBe('completed')
    // 第一次清污把无来源细节挂靠相近来源 → 内部程序复检当场抓住并反馈 →
    // 第二次清污改为 newInvention 申报 → 重对账通过（不必走到 quality-gate 才发现）
    const repairs = invocations.filter(request => request.messages[0].content.includes('【未决无来源主张】'))
    expect(repairs).toHaveLength(2)
    expect(repairs[1].messages[0].content).toContain(TERMINAL_CLAIM_QUOTE)
    expect(Object.keys(result.taskLedgers)).toEqual(expect.arrayContaining([
      'terminal-claim-repair', 'terminal-claim-repair-retry'
    ]))
    expect(result.report.artifacts['terminal-claim-recheck']).toMatchObject({
      review: { approved: true },
      pendingInventions: [{ quote: TERMINAL_CLAIM_QUOTE }]
    })
    expect(result.report.stages.find(item => item.id === 'quality-gate')?.status).toBe('completed')
    expect(state?.assets?.approvedInventions).toEqual([{
      id: 'invention:1:terminal-1',
      chapterIndex: 1,
      quote: TERMINAL_CLAIM_QUOTE,
      reason: '终末对账清污显式申报：写作方申报的新发明'
    }])
    expect(state?.snapshot.version).toBe(1)
  })

  it('终末对账清污后仍有未决无来源主张时由 quality-gate 判死且不提交', async () => {
    const { result, state, invocations } = await setup(
      true, false, false, false, false, false, false, false, false, false,
      false, false, false, false, false, true, true
    )

    expect(result.report.status).toBe('failed')
    // 清污上限 2 次：模型恰被调用两次，重对账仍脏即交 quality-gate 判死
    expect(invocations.filter(request => request.messages[0].content.includes('【未决无来源主张】'))).toHaveLength(2)
    const gate = result.report.stages.find(item => item.id === 'quality-gate')
    expect(gate?.status).toBe('failed')
    expect(gate?.error).toContain('terminal claim ledger rejected chapter 1')
    expect(gate?.error).toContain('无来源主张')
    // 判死消息附未决主张引证，真机诊断不必翻 attempts artifact
    expect(gate?.error).toContain(TERMINAL_CLAIM_QUOTE)
    expect(result.report.stages.find(item => item.id === 'commit')?.status).toBe('skipped')
    expect(state?.snapshot.version).toBe(0)
    expect(state?.assets).toBeNull()
  })

  it('砚秋裁决含未登场角色名时被裁决泄露闸打回重出，泄露不进入返修指令链', async () => {
    const { result, state } = await setup(
      false, false, false, false, false, false, false, false, false, false,
      false, false, false, false, false, false, false, false, false, true
    )

    expect(
      result.report.status,
      JSON.stringify(result.report.stages.filter(stage => stage.status === 'failed'), null, 2)
    ).toBe('completed')
    // 第一次裁决把全局知识写进返修指令 → 确定性打回 → 语义重试重出干净裁决
    expect(result.report.stages.find(item => item.id === 'review-merge')?.attemptCount).toBe(2)
    expect(state?.assets?.chapters[0].finalDecision.approved).toBe(true)
    expect(JSON.stringify(state?.assets?.chapters[0])).not.toContain(LATER_ROLE_NAME)
    expect(state?.snapshot.version).toBe(1)
  })

  it('返修稿自行引入未登场角色名时被返修泄露闸打回重出，不进入下游核验', async () => {
    const { result, state } = await setup(
      false, false, false, true, false, false, false, false, false, false,
      false, false, false, false, false, false, false, false, false, false, true
    )

    expect(
      result.report.status,
      JSON.stringify(result.report.stages.filter(stage => stage.status === 'failed'), null, 2)
    ).toBe('completed')
    // 第一次返修稿含未登场角色 → 确定性打回 → 第二次干净放行，下游只见干净稿
    expect(result.report.stages.find(item => item.id === 'revision')?.attemptCount).toBe(2)
    expect(state?.assets?.chapters[0].firstRevision.chapter).not.toContain(LATER_ROLE_NAME)
    expect(state?.assets?.chapters[0].finalText.chapter).not.toContain(LATER_ROLE_NAME)
    expect(state?.snapshot.version).toBe(1)
  })

  it('初稿引入未登场角色名时被泄露闸当场打回重出，不走到凭证提取才死', async () => {
    const { result, state } = await setup(
      false, false, false, false, false, false, false, false, false, false,
      false, false, false, false, false, false, false, false, false, false,
      false, true
    )

    expect(
      result.report.status,
      JSON.stringify(result.report.stages.filter(stage => stage.status === 'failed'), null, 2)
    ).toBe('completed')
    // 第一次初稿含未登场角色 → 确定性打回 → 第二次干净，后续全线只见干净稿
    expect(result.report.stages.find(item => item.id === 'draft')?.attemptCount).toBe(2)
    expect(state?.assets?.chapters[0].draft.chapter).not.toContain(LATER_ROLE_NAME)
    expect(state?.assets?.chapters[0].finalText.chapter).not.toContain(LATER_ROLE_NAME)
    expect(state?.snapshot.version).toBe(1)
  })

  it('砚秋在 deliberation 思考中触及锁定谜底而指令干净时正常放行', async () => {
    const { result, state } = await setup(
      false, false, false, false, false, false, false, false, false, false,
      false, false, false, false, false, false, false, false, false, false,
      false, false, true
    )

    expect(
      result.report.status,
      JSON.stringify(result.report.stages.filter(stage => stage.status === 'failed'), null, 2)
    ).toBe('completed')
    // 思考字段不查：一次通过不被打回；她的 deliberation 原样保留在裁决工件里
    expect(result.report.stages.find(item => item.id === 'review-merge')?.attemptCount).toBe(1)
    expect(state?.assets?.chapters[0].initialDecision.deliberation).toContain(LOCKED_FACT_MARKER)
    // 但谜底不会因此进入正文
    expect(state?.assets?.chapters[0].finalText.chapter).not.toContain(LOCKED_FACT_MARKER)
    expect(state?.snapshot.version).toBe(1)
  })

  it('重议时把待裁新发明踢回给写作方被结构校验打回，逐条补裁后放行', async () => {
    const { result, state, invocations } = await setup(
      false, false, false, false, false, false, false, false, false, true,
      false, true, false, false, false, false, false, false, false, false,
      false, false, false, true
    )

    expect(
      result.report.status,
      JSON.stringify(result.report.stages.filter(stage => stage.status === 'failed'), null, 2)
    ).toBe('completed')
    // 第一次重议 pendingInventions 非空却 rulings 为空 → 结构校验打回 →
    // 第二次逐条给出 adopt/remove → 放行
    expect(result.report.stages.find(item => item.id === 'review-decision-reconciliation')?.attemptCount).toBe(2)
    const reconciliations = invocations.filter(request => (
      request.messages[0].content.includes('【裁决核验意见】')
      && request.messages[0].content.includes('【待裁新发明】')
    ))
    expect(reconciliations).toHaveLength(2)
    // prompt 明确禁止"交砚秋裁决"踢皮球话术
    expect(reconciliations[0].messages[0].content).toContain('你就是砚秋本人，本轮即终裁')
    expect(state?.assets?.approvedInventions).toEqual([{
      id: 'invention:1:1',
      chapterIndex: 1,
      quote: INVENTION_QUOTE,
      reason: '无害且有生活质感'
    }])
    expect(state?.snapshot.version).toBe(1)
  })

  it('返修漏掉裁决回执时在同一轮触发语义修复后再进入复审', async () => {
    const { result, state, invocations } = await setup(
      false,
      false,
      false,
      true,
      false,
      false,
      true
    )

    expect(result.report.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'revision')?.attemptCount).toBe(2)
    expect(invocations.some(request => request.messages[0].content.includes('必须严格覆盖：KNOWLEDGE_BOUNDARY'))).toBe(true)
    expect(state?.assets?.chapters[0].firstRevision).toMatchObject({
      revisionReceipts: [{ code: 'KNOWLEDGE_BOUNDARY', applied: true }]
    })
    expect(state?.snapshot.version).toBe(1)
  })

  it('返修回执与正文不一致时在同一轮执行一次合规补修', async () => {
    const { result, state, invocations } = await setup(
      false,
      false,
      false,
      true,
      false,
      false,
      false,
      false,
      true
    )

    expect(result.report.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'revision-verification')?.attemptCount).toBe(1)
    expect(result.report.stages.find(item => item.id === 'revision-compliance-repair')?.attemptCount).toBe(1)
    expect(invocations.filter(request => (
      request.system.includes('听雪庐史官') && request.messages[0].content.includes('【砚秋裁决】')
    ))).toHaveLength(2)
    expect(state?.assets?.chapters[0].firstRevision).toMatchObject({
      revisionReceipts: [{ code: 'KNOWLEDGE_BOUNDARY', applied: true }]
    })
    expect(state?.snapshot.version).toBe(1)
  })

  it('裁决核验拒绝时先由砚秋重议再决定是否返修正文', async () => {
    const { result, state, invocations } = await setup(
      false,
      false,
      false,
      true,
      false,
      false,
      false,
      false,
      false,
      true
    )

    expect(result.report.status).toBe('completed')
    expect(result.report.stages.find(item => item.id === 'review-decision-verification')?.attemptCount).toBe(1)
    expect(result.report.stages.find(item => item.id === 'review-decision-reconciliation')?.attemptCount).toBe(1)
    expect(state?.assets?.chapters[0].initialDecision.approved).toBe(true)
    expect(invocations.some(request => request.system.includes('只重议裁决，不改正文'))).toBe(true)
    expect(state?.snapshot.version).toBe(1)
  })

  it('凭证官提取到未申报的无来源主张时，程序强制并入砚秋裁决驱动返修', async () => {
    const { result, state } = await setup(
      false, false, false, false, false, false, false, false, false, false,
      true
    )

    expect(result.report.status).toBe('completed')
    expect(state?.assets?.chapters[0].initialDecision.approved).toBe(false)
    expect(state?.assets?.chapters[0].initialDecision.requiredRevisions.map(item => item.code))
      .toContain('UNDECLARED_UNSOURCED_CLAIM')
    expect(result.report.stages.find(item => item.id === 'revision')?.attemptCount).toBe(1)
    expect(state?.assets?.chapters[0].firstRevision.revisionReceipts?.map(item => item.code))
      .toContain('UNDECLARED_UNSOURCED_CLAIM')
    expect(state?.snapshot.version).toBe(1)
  })

  it('写作方申报 new-invention 且砚秋 adopt 后，提交资产登记可复用来源', async () => {
    const { result, state } = await setup(
      false, false, false, false, false, false, false, false, false, false,
      false, true
    )

    expect(result.report.status).toBe('completed')
    expect(state?.assets?.schemaVersion).toBe(2)
    expect(state?.assets?.approvedInventions).toEqual([{
      id: 'invention:1:1',
      chapterIndex: 1,
      quote: INVENTION_QUOTE,
      reason: '无害且有生活质感'
    }])
    expect(state?.assets?.chapters[0].claimAudit?.pendingInventions).toHaveLength(1)
    expect(state?.snapshot.version).toBe(1)
  })

  it('砚秋裁定 remove 而返修稿仍保留该引证时，返修任务确定性熔断且不提交', async () => {
    const { result, state } = await setup(
      false, false, false, false, false, false, false, false, false, false,
      false, true, true
    )

    expect(result.report.status).toBe('failed')
    expect(result.report.stages.find(item => item.id === 'revision')?.status).toBe('failed')
    expect(result.report.stages.find(item => item.id === 'commit')?.status).toBe('skipped')
    expect(state?.snapshot.version).toBe(0)
    expect(state?.assets).toBeNull()
  })

  it('固定样本的五章覆盖类型保持完整', () => {
    expect(SPIKE_SAMPLE_BOOK.chapters.map(item => item.coverage)).toEqual([
      'progression', 'dialogue', 'knowledge-isolation', 'action', 'long-context'
    ])
  })
})
