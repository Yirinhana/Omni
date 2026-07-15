import { describe, expect, it } from 'vitest'
import type { TaskRequestContext } from '@/runtime/subagents/types'
import {
  buildBriefRequest,
  buildBriefRevisionRequest,
  buildDecisionReconciliationRequest,
  buildDecisionVerificationRequest,
  buildDraftRequest,
  buildEditRequest,
  buildMergeRequest,
  buildRevisionRequest,
  buildRevisionVerificationRequest,
  buildReviewRequest,
  buildRoleSimulationRequest,
  type SpikePriorChapter
} from './spikePrompts'
import { SPIKE_SAMPLE_BOOK } from './spikeSample'
import type { ChapterBriefArtifact, RoleSimulationArtifact, SpikeReviewArtifact } from './spikeStageSchemas'

const primary: TaskRequestContext = {
  attemptId: 'a1',
  attemptIndex: 0,
  plan: { modelRole: 'planner', kind: 'primary' },
  validationErrors: []
}

describe('spike prompt isolation', () => {
  it('角色侍从看不到终局、隐藏真相、未来章和其他角色私念', () => {
    const prompt = buildRoleSimulationRequest(3, 'zhou-mi', primary).messages[0].content

    for (const ending of SPIKE_SAMPLE_BOOK.lockedEndings) expect(prompt).not.toContain(ending.text)
    for (const fact of SPIKE_SAMPLE_BOOK.facts.filter(item => item.earliestReaderChapter === null)) {
      expect(prompt).not.toContain(fact.text)
    }
    expect(prompt).not.toContain('林砚不会向陈叔说明触物影像')
    expect(prompt).not.toContain('第十三天交接')
    expect(prompt).not.toContain('遗失物主人')
  })

  it('谋篇师能看到锁定终局并被要求逐项保留禁揭 fact id', () => {
    const prompt = buildBriefRequest(1, [], primary).messages[0].content
    expect(prompt).toContain(SPIKE_SAMPLE_BOOK.lockedEndings[0].text)
    expect(prompt).toContain('forgetting-office')
    expect(prompt).toContain('forbiddenFacts 只能逐项原样填写')
    expect(prompt).toContain('必须逐字逐项照录')
    expect(prompt).toContain('不得自行新增或收紧角色边界')
    expect(prompt).toContain('LOCKED_FACT_')
  })

  it('写前纠偏携带原 Brief、预检证据与不可改动的固定契约', () => {
    const chapter = SPIKE_SAMPLE_BOOK.chapters[0]
    const brief: ChapterBriefArtifact = {
      chapterIndex: chapter.index,
      title: chapter.title,
      globalPosition: '开篇',
      objective: chapter.objective,
      openingState: chapter.openingState,
      endingState: chapter.endingState,
      mustHappen: chapter.mustHappen,
      forbiddenFacts: chapter.forbiddenFactIds,
      characterBoundaries: [{ roleId: 'lin-yan', knows: ['钥匙生锈'], mustNotAssume: ['隐藏机制'] }],
      foreshadowActions: ['提前出现未来日期戳'],
      hook: chapter.hook
    }
    const request = buildBriefRevisionRequest(1, brief, {
      chapterIndex: 1,
      dimension: 'preflight',
      approved: false,
      summary: '出现未来线索',
      findings: [{ severity: 'high', code: 'future-clue', evidence: '日期戳', message: '提前公开', fix: '删除' }],
      requiredRevisions: ['删除未来日期戳'],
      globalImpact: '无'
    }, [], primary)
    const prompt = request.messages[0].content

    expect(prompt).toContain('提前出现未来日期戳')
    expect(prompt).toContain('删除未来日期戳')
    expect(prompt).toContain(chapter.hook)
    expect(request.system).toContain('可变字段补丁')
    expect(prompt).toContain('只输出 chapterIndex、globalPosition、foreshadowActions')
    expect(prompt).toContain('无需修改时必须逐字逐项照录原值')
  })

  it('史官只看到不透明禁揭标识，不看到锁定真相正文', () => {
    const brief: ChapterBriefArtifact = {
      chapterIndex: 1,
      title: '每天生锈的钥匙',
      globalPosition: '开篇',
      objective: '立证',
      openingState: '清晨',
      endingState: '出门',
      mustHappen: ['钥匙生锈'],
      forbiddenFacts: ['forgetting-office', 'living-anchor'],
      characterBoundaries: [{ roleId: 'lin-yan', knows: ['钥匙'], mustNotAssume: ['真相'] }],
      foreshadowActions: [],
      hook: '照片空位'
    }
    const role: RoleSimulationArtifact = {
      chapterIndex: 1,
      roleId: 'lin-yan',
      immediateGoal: '找证据',
      emotion: '警惕',
      knownFactsUsed: ['钥匙生锈'],
      unknownsPreserved: ['原因'],
      actions: [{ action: '拍照', motive: '留证', trigger: '锈迹', expectedConsequence: '可复查' }],
      unacceptableActions: ['凭空猜中真相'],
      dialogueIntent: '确认事实'
    }
    const prior: SpikePriorChapter[] = []
    const prompt = buildDraftRequest(1, brief, [role], prior, primary).messages[0].content

    expect(prompt).toContain('LOCKED_FACT_')
    expect(prompt).not.toContain('forgetting-office')
    expect(prompt).not.toContain('living-anchor')
    expect(prompt).not.toContain(SPIKE_SAMPLE_BOOK.lockedEndings[0].text)
    expect(prompt).toContain('foreshadowActions 是正文交付要求')
  })

  it('修复尝试携带校验错误和上次原文且限制内部传输重试', () => {
    const repaired = buildRoleSimulationRequest(2, 'lin-yan', {
      ...primary,
      attemptIndex: 1,
      plan: { modelRole: 'planner', kind: 'repair' },
      previousFailureKind: 'semantic',
      previousRaw: '{"roleId":"lin-yan"}',
      validationErrors: ['$.actions: 不得为空']
    })

    expect(repaired.transportRetries).toBe(1)
    expect(repaired.messages[0].content).toContain('$.actions: 不得为空')
    expect(repaired.messages[0].content).toContain('{"roleId":"lin-yan"}')
  })

  it('校书被明确要求保留全文并满足最终机械字数门', () => {
    const chapter = SPIKE_SAMPLE_BOOK.chapters[0]
    const draft = {
      chapterIndex: chapter.index,
      title: chapter.title,
      chapter: '锈迹。'.repeat(500),
      summary: '发现异常',
      changes: ['记录锈迹']
    }
    const request = buildEditRequest(chapter.index, {
      chapterIndex: chapter.index,
      title: chapter.title,
      globalPosition: '开篇',
      objective: chapter.objective,
      openingState: chapter.openingState,
      endingState: chapter.endingState,
      mustHappen: chapter.mustHappen,
      forbiddenFacts: chapter.forbiddenFactIds,
      characterBoundaries: [],
      foreshadowActions: [],
      hook: chapter.hook
    }, draft, {
      approved: true,
      findings: [],
      stats: { characters: 1_500, paragraphs: 1, shortParagraphRatio: 1, duplicateParagraphs: 0 }
    }, primary)

    expect(request.messages[0].content).toContain('不得缩写、概述或删减既有事件')
    expect(request.messages[0].content).toContain('foreshadowActions、endingState 与 hook 必须逐项保留或落实')
    expect(request.messages[0].content).toContain('去除空白后不得少于')
  })

  it('砚秋汇合审查时拥有全局权威事实并必须驳回无来源推断', () => {
    const chapter = SPIKE_SAMPLE_BOOK.chapters[0]
    const brief: ChapterBriefArtifact = {
      chapterIndex: chapter.index,
      title: chapter.title,
      globalPosition: '开篇',
      objective: chapter.objective,
      openingState: chapter.openingState,
      endingState: chapter.endingState,
      mustHappen: chapter.mustHappen,
      forbiddenFacts: chapter.forbiddenFactIds,
      characterBoundaries: [{ roleId: 'lin-yan', knows: ['sister-existed'], mustNotAssume: ['影像中的人影身份'] }],
      foreshadowActions: [],
      hook: chapter.hook
    }
    const text = {
      chapterIndex: chapter.index,
      title: chapter.title,
      chapter: '完整正文。'.repeat(400),
      summary: '获得线索',
      changes: ['锁定地点']
    }
    const reviews: SpikeReviewArtifact[] = [{
      chapterIndex: chapter.index,
      dimension: 'supervision',
      approved: false,
      summary: '体态不符',
      findings: [{ severity: 'high', code: 'IDENTITY_GUESS', evidence: '瘦高', message: '不是姐姐', fix: '明确否定身份' }],
      requiredRevisions: ['明确不是姐姐'],
      globalImpact: '动机'
    }]
    const priorDecision = {
      chapterIndex: chapter.index,
      approved: false,
      summary: '需降低身份判断',
      requiredRevisions: [{
        code: 'REMOVE_IDENTITY_GUESS',
        target: '人影身份',
        evidence: '那是姐姐',
        instruction: '改成无法辨认的人影'
      }],
      retainedStrengths: ['证据链']
    }
    const priorVerification = {
      chapterIndex: chapter.index,
      approved: true,
      summary: '已落实',
      requiredRevisions: [],
      retainedStrengths: ['身份保持未知']
    }
    const request = buildMergeRequest(
      chapter.index,
      brief,
      text,
      [...reviews],
      primary,
      true,
      undefined,
      { decision: priorDecision, verification: priorVerification }
    )
    const independentReview = buildReviewRequest(
      chapter.index,
      'supervision',
      brief,
      text,
      [],
      primary
    )
    const decisionVerification = buildDecisionVerificationRequest(
      chapter.index,
      brief,
      text,
      priorDecision,
      [...reviews],
      primary
    )
    const decisionReconciliation = buildDecisionReconciliationRequest(
      chapter.index,
      brief,
      text,
      priorDecision,
      {
        chapterIndex: chapter.index,
        approved: false,
        summary: '裁决弱化了章级信号',
        requiredRevisions: [{
          code: 'DECISION_CONFLICT_FORESHADOW',
          target: '原裁决',
          evidence: '原裁决要求删除锁定伏笔',
          instruction: '恢复章级信号'
        }],
        retainedStrengths: ['其余裁决可执行']
      },
      [...reviews],
      primary
    )

    expect(request.messages[0].content).toContain('【全局权威事实】')
    expect(request.messages[0].content).toContain('连续时间片')
    expect(request.messages[0].content).toContain('【上一轮有效裁决（含程序机械门禁）与返修合规核验】')
    expect(request.messages[0].content).toContain('PRIOR_DECISION_CONFLICT_')
    expect(request.messages[0].content).toContain('mustHappen、foreshadowActions、endingState 与 hook')
    expect(request.messages[0].content).toContain('审查只是待核证意见，不是权威事实')
    expect(request.messages[0].content).toContain('否定性身份认定')
    expect(request.messages[0].content).toContain('EXAMPLE_ISSUE_DO_NOT_COPY')
    expect(independentReview.messages[0].content).toContain('foreshadowActions、endingState 与 hook 是否在正文真实落地')
    expect(decisionVerification.system).toContain('独立裁决核验侍从')
    expect(decisionVerification.messages[0].content).toContain('“暂不解释”只禁止解释因果')
    expect(decisionVerification.messages[0].content).toContain('DECISION_OMISSION_')
    expect(decisionReconciliation.system).toContain('只重议裁决，不改正文')
    expect(decisionReconciliation.messages[0].content).toContain('不得为了消除冲突而弱化 ChapterBrief')
  })

  it('返修提示词要求逐条回执砚秋裁决并保留必发生事件', () => {
    const chapter = SPIKE_SAMPLE_BOOK.chapters[2]
    const brief: ChapterBriefArtifact = {
      chapterIndex: chapter.index,
      title: chapter.title,
      globalPosition: '第三章',
      objective: chapter.objective,
      openingState: chapter.openingState,
      endingState: chapter.endingState,
      mustHappen: chapter.mustHappen,
      forbiddenFacts: chapter.forbiddenFactIds,
      characterBoundaries: [],
      foreshadowActions: [],
      hook: chapter.hook
    }
    const decision = {
      chapterIndex: chapter.index,
      approved: false,
      summary: '证据链缺项',
      requiredRevisions: [{
        code: 'RESTORE_RUST_EVIDENCE',
        target: '柜脚划痕',
        evidence: '正文没有锈粉',
        instruction: '补回锈粉并降低结论确定性'
      }],
      retainedStrengths: ['现场气氛']
    }
    const request = buildRevisionRequest(chapter.index, brief, {
      chapterIndex: chapter.index,
      title: chapter.title,
      chapter: '完整正文。'.repeat(400),
      summary: '进入站台',
      changes: ['发现划痕']
    }, decision, primary)
    const prompt = request.messages[0].content

    expect(prompt).toContain('mustHappen、foreshadowActions、endingState 与 hook 必须全部保留或落实')
    expect(prompt).toContain('revisionReceipts 必须与砚秋裁决 requiredRevisions 的 code 逐项一一对应')
    expect(prompt).toContain('RESTORE_RUST_EVIDENCE')
    expect(prompt).toContain('返修后正文中落实该指令的具体句子或事件')
  })

  it('返修合规核验只允许核对原始裁决并可驱动同轮补修', () => {
    const chapter = SPIKE_SAMPLE_BOOK.chapters[1]
    const decision = {
      chapterIndex: chapter.index,
      approved: false,
      summary: '触觉描写超界',
      requiredRevisions: [{
        code: 'TACTILE_SENSE_BEYOND_ABILITY',
        target: '桌腿触觉',
        evidence: '仍在推断物件历史',
        instruction: '只保留物理刺痛'
      }],
      retainedStrengths: ['碗底磨痕']
    }
    const text = {
      chapterIndex: chapter.index,
      title: chapter.title,
      chapter: '完整正文。'.repeat(400),
      summary: '查看早餐碗',
      changes: ['周弥加入调查'],
      revisionReceipts: [{
        code: 'TACTILE_SENSE_BEYOND_ABILITY',
        applied: true,
        evidence: '已删除越界描写'
      }]
    }
    const verification = buildRevisionVerificationRequest(chapter.index, decision, text, primary)

    expect(verification.system).toContain('返修合规核验侍从')
    expect(verification.messages[0].content).toContain('TACTILE_SENSE_BEYOND_ABILITY')
    expect(verification.messages[0].content).toContain('不得创造原裁决之外的编码')

    const repair = buildRevisionRequest(chapter.index, {
      chapterIndex: chapter.index,
      title: chapter.title,
      globalPosition: '第二章',
      objective: chapter.objective,
      openingState: chapter.openingState,
      endingState: chapter.endingState,
      mustHappen: chapter.mustHappen,
      forbiddenFacts: chapter.forbiddenFactIds,
      characterBoundaries: [],
      foreshadowActions: [],
      hook: chapter.hook
    }, text, decision, primary, {
      ...decision,
      summary: '回执与正文不一致'
    })
    expect(repair.messages[0].content).toContain('【返修合规核验】')
    expect(repair.messages[0].content).toContain('回执与正文不一致')
  })
})
