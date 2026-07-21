import { describe, expect, it } from 'vitest'
import type { TaskRequestContext } from '@/runtime/subagents/types'
import { buildChapterAuthorityIndex } from './spikeClaimLedger'
import {
  buildBriefRequest,
  buildBriefRevisionRequest,
  buildDecisionReconciliationRequest,
  buildDecisionVerificationRequest,
  buildDraftRequest,
  buildEditRequest,
  buildGroundingRequest,
  buildMergeRequest,
  buildPreflightRequest,
  buildReaderReviewRequest,
  buildRevisionRequest,
  buildRevisionVerificationRequest,
  buildReviewRequest,
  buildRoleSimulationRequest,
  buildTerminalClaimRepairRequest,
  buildTerminalStyleRepairRequest,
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

const authorityOne = buildChapterAuthorityIndex(1, [], [])

const HIDDEN_STRINGS = ['回声井', '索引合金', '活体锚', '集体遗忘', '缓冲日', '林晚主动把自己从城市记忆中删除']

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

  it('谋篇师能看到锁定终局，但只输出由模型负责的可变规划字段', () => {
    const request = buildBriefRequest(1, [], primary)
    const prompt = request.messages[0].content
    const outputShape = prompt.split('【输出结构】')[1].split('\n\n')[0]
    expect(prompt).toContain(SPIKE_SAMPLE_BOOK.lockedEndings[0].text)
    expect(prompt).toContain('forgetting-office')
    expect(request.system).toContain('固定章契约与角色边界由程序原样装配')
    expect(prompt).toContain('只输出 chapterIndex、globalPosition、foreshadowActions')
    expect(prompt).toContain('foreshadowActions 最多 5 项')
    expect(prompt).toContain('禁止为了显得丰富而凭空新增')
    expect(prompt).toContain('不得替未来章节写死编号排期')
    expect(outputShape).not.toContain('forbiddenFacts')
    expect(outputShape).not.toContain('characterBoundaries')
    expect(outputShape).not.toContain('mustHappen')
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

  it('写前预检只允许阻断可变 Brief 字段', () => {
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
      characterBoundaries: [],
      foreshadowActions: ['玻璃反光中的模糊轮廓'],
      hook: chapter.hook
    }
    const prompt = buildPreflightRequest(1, brief, [], primary).messages[0].content

    expect(prompt).toContain('只能阻断 globalPosition 或 foreshadowActions')
    expect(prompt).toContain('不得要求修改固定契约、rolePrivateCues、数据结构或新增字段')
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
      knowledgeRefsUsed: ['fact:rusting-key'],
      unknownsPreserved: ['原因'],
      actions: [{ action: '拍照', motive: '留证', trigger: '锈迹', expectedConsequence: '可复查' }],
      unacceptableActions: ['凭空猜中真相'],
      dialogueIntent: '确认事实'
    }
    const prior: SpikePriorChapter[] = []
    const prompt = buildDraftRequest(1, brief, [role], prior, authorityOne, primary).messages[0].content

    expect(prompt).toContain('LOCKED_FACT_')
    expect(prompt).not.toContain('forgetting-office')
    expect(prompt).not.toContain('living-anchor')
    expect(prompt).not.toContain(SPIKE_SAMPLE_BOOK.lockedEndings[0].text)
    expect(prompt).toContain('foreshadowActions 是正文交付要求')
    expect(prompt).toContain('【固定叙事焦点】')
    expect(prompt).toContain('不得新增权威输入未给出的精确时长')
    expect(prompt).toContain('不得为了延后谜题而突然忘记最明显的问题')
    expect(prompt).toContain('actions 只是候选行为')
    expect(prompt).toContain('林晚留下的旧钥匙每天清晨都会重新长出薄锈。')
    expect(prompt).toContain('引用已由程序还原为本角色知识原文')
    expect(prompt).toContain('"knowledgeUsed"')
    expect(buildDraftRequest(1, brief, [role], prior, authorityOne, primary).maxTokens).toBe(8_192)
  })

  it('试读官只有读者视野，不含契约细节与隐藏事实', () => {
    const chapter = SPIKE_SAMPLE_BOOK.chapters[0]
    const request = buildReaderReviewRequest(1, {
      chapterIndex: 1,
      title: chapter.title,
      chapter: '影像只露出14，林砚却立刻认定是314号柜。',
      summary: '线索出现。',
      changes: ['获得地点'],
      claims: []
    }, [], primary)
    const prompt = request.messages[0].content

    expect(request.system).toContain('听雪庐试读官')
    expect(request.system).toContain('只读过公开正文')
    expect(prompt).toContain('五项反向核验')
    expect(prompt).toContain('同一段前后感知是否自相矛盾')
    expect(prompt).toContain('不得在修复结构化 JSON 时声称正文')
    expect(prompt).not.toContain('mustHappen')
    for (const hidden of HIDDEN_STRINGS) expect(JSON.stringify(request)).not.toContain(hidden)
  })

  it('凭证官只看章内权威来源，逐句提取主张且不知未来剧情', () => {
    const chapter = SPIKE_SAMPLE_BOOK.chapters[0]
    const brief: ChapterBriefArtifact = {
      chapterIndex: 1,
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
    }
    const request = buildGroundingRequest(1, brief, {
      chapterIndex: 1,
      title: chapter.title,
      chapter: '林晚以前每天都会把钥匙挂在窗边。',
      summary: '出现无来源往事。',
      changes: ['无'],
      claims: []
    }, [], authorityOne, primary)
    const prompt = request.messages[0].content

    expect(request.system).toContain('听雪庐凭证官')
    expect(request.system).toContain('此外的设定、结局与未来剧情一概不存在')
    expect(prompt).toContain('可引用事实来源（你的全部世界')
    expect(prompt).toContain('fact:rusting-key')
    expect(prompt).toContain('actions 只是候选行为')
    expect(prompt).toContain('proposal-as-fact')
    for (const hidden of HIDDEN_STRINGS) expect(JSON.stringify(request)).not.toContain(hidden)
    for (const ending of SPIKE_SAMPLE_BOOK.lockedEndings) {
      expect(JSON.stringify(request)).not.toContain(ending.text)
    }
  })

  it('史官与校书请求注入作者文风范本并禁止照抄专名', () => {
    const chapter = SPIKE_SAMPLE_BOOK.chapters[0]
    const brief: ChapterBriefArtifact = {
      chapterIndex: 1, title: chapter.title, globalPosition: '开篇', objective: chapter.objective,
      openingState: chapter.openingState, endingState: chapter.endingState, mustHappen: chapter.mustHappen,
      forbiddenFacts: chapter.forbiddenFactIds, characterBoundaries: [], foreshadowActions: [], hook: chapter.hook
    }
    const draft = buildDraftRequest(1, brief, [], [], authorityOne, primary).messages[0].content
    expect(draft).toContain('文风范本')
    expect(draft).toContain('只学写法不学内容')
    expect(draft).toContain('一个都不得出现在正文里')
  })

  it('史官与校书请求包含封闭来源集合与申报指令', () => {
    const chapter = SPIKE_SAMPLE_BOOK.chapters[0]
    const brief: ChapterBriefArtifact = {
      chapterIndex: 1,
      title: chapter.title,
      globalPosition: '开篇',
      objective: chapter.objective,
      openingState: chapter.openingState,
      endingState: chapter.endingState,
      mustHappen: chapter.mustHappen,
      forbiddenFacts: chapter.forbiddenFactIds,
      characterBoundaries: [{ roleId: 'lin-yan', knows: ['钥匙'], mustNotAssume: ['真相'] }],
      foreshadowActions: [],
      hook: chapter.hook
    }
    const draft = buildDraftRequest(1, brief, [], [], authorityOne, primary)
    const prompt = draft.messages[0].content
    expect(prompt).toContain('claims 申报义务')
    expect(prompt).toContain('newInvention')
    expect(prompt).toContain('fact:rusting-key')
    expect(prompt).toContain('无因果日常布景')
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
      changes: ['记录锈迹'],
      claims: []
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
    }, [], [{
      chapterIndex: chapter.index,
      roleId: 'lin-yan',
      immediateGoal: '确认锈迹',
      emotion: '警觉',
      knowledgeRefsUsed: ['fact:rusting-key'],
      unknownsPreserved: ['锈迹成因'],
      actions: [{ action: '检查锈层', motive: '留证', trigger: '看见薄锈', expectedConsequence: '获得可复查观察' }],
      unacceptableActions: ['直接猜中真相'],
      dialogueIntent: '确认物证'
    }], authorityOne, primary)

    expect(request.messages[0].content).toContain('不得缩写、概述或删减既有事件')
    expect(request.messages[0].content).toContain('foreshadowActions、endingState 与 hook 必须逐项保留或落实')
    expect(request.messages[0].content).toContain('删减总量不得超过一成')
    expect(request.messages[0].content).toContain('可引用事实来源（封闭集合）')
    expect(request.messages[0].content).toContain('不得为保留原稿句子而反向补设定')
  })

  it('全文任务在砚秋 M3 降级时提高输出预算，避免思考挤占完整 JSON', () => {
    const roleRequest = buildRoleSimulationRequest(1, 'lin-yan', {
      ...primary,
      attemptIndex: 6,
      plan: { modelRole: 'concierge', kind: 'fallback' }
    })
    const brief: ChapterBriefArtifact = {
      chapterIndex: 1,
      title: '每天生锈的钥匙',
      globalPosition: '开篇',
      objective: SPIKE_SAMPLE_BOOK.chapters[0].objective,
      openingState: SPIKE_SAMPLE_BOOK.chapters[0].openingState,
      endingState: SPIKE_SAMPLE_BOOK.chapters[0].endingState,
      mustHappen: SPIKE_SAMPLE_BOOK.chapters[0].mustHappen,
      forbiddenFacts: SPIKE_SAMPLE_BOOK.chapters[0].forbiddenFactIds,
      characterBoundaries: [],
      foreshadowActions: [],
      hook: SPIKE_SAMPLE_BOOK.chapters[0].hook
    }
    const role: RoleSimulationArtifact = {
      chapterIndex: 1,
      roleId: 'lin-yan',
      immediateGoal: '确认锈迹',
      emotion: '警觉',
      knowledgeRefsUsed: ['fact:rusting-key'],
      unknownsPreserved: ['成因'],
      actions: [{ action: '观察', motive: '留证', trigger: '薄锈', expectedConsequence: '形成观察' }],
      unacceptableActions: ['猜真相'],
      dialogueIntent: '确认物证'
    }
    const draft = buildDraftRequest(1, brief, [role], [], authorityOne, {
      ...primary,
      attemptIndex: 6,
      plan: { modelRole: 'concierge', kind: 'fallback' }
    })

    expect(roleRequest.maxTokens).toBe(8_192)
    expect(draft.maxTokens).toBe(16_384)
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
      changes: ['锁定地点'],
      claims: []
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
      {
        approved: true,
        findings: [{
          severity: 'medium',
          code: 'TOO_LONG',
          evidence: '4200 字符，上限 3920',
          message: '章节明显偏离目标长度',
          fix: '删去重复解释并收紧场景'
        }],
        stats: {
          characters: 4200,
          paragraphs: 100,
          shortParagraphRatio: 0.8,
          duplicateParagraphs: 0
        }
      },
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
    const readerReview = buildReaderReviewRequest(chapter.index, text, [], primary)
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
        }]
      },
      [...reviews],
      primary
    )

    expect(request.messages[0].content).toContain('【全局权威事实】')
    expect(request.messages[0].content).toContain('连续时间片')
    expect(request.messages[0].content).toContain('【上一轮有效裁决（含程序机械门禁）与返修合规核验】')
    expect(request.messages[0].content).toContain('TOO_LONG 必须逐案裁决')
    expect(request.messages[0].content).toContain('不得静默忽略')
    expect(request.messages[0].content).toContain('PRIOR_DECISION_CONFLICT_')
    expect(request.messages[0].content).toContain('mustHappen、foreshadowActions、endingState 与 hook')
    expect(request.messages[0].content).toContain('审查只是待核证意见，不是权威事实')
    expect(request.messages[0].content).toContain('否定性身份认定')
    expect(request.messages[0].content).toContain('EXAMPLE_ISSUE_DO_NOT_COPY')
    expect(independentReview.messages[0].content).toContain('foreshadowActions、endingState 与 hook 是否在正文真实落地')
    expect(readerReview.system).toContain('听雪庐试读官')
    expect(readerReview.messages[0].content).toContain('五项反向核验')
    expect(readerReview.messages[0].content).toContain('同一段前后感知是否自相矛盾')
    expect(readerReview.messages[0].content).toContain('第三人称限知跟随')
    expect(decisionVerification.system).toContain('独立裁决核验侍从')
    expect(decisionVerification.messages[0].content).toContain('“暂不解释”只禁止解释因果')
    expect(decisionVerification.messages[0].content).toContain('DECISION_OMISSION_')
    expect(decisionVerification.messages[0].content.split('【输出结构】')[1].split('\n\n')[0]).not.toContain('retainedStrengths')
    expect(decisionReconciliation.system).toContain('只重议裁决，不改正文')
    expect(decisionReconciliation.messages[0].content).toContain('不得为了消除冲突而弱化 ChapterBrief')

    const withInventions = buildMergeRequest(
      chapter.index, brief, text, [...reviews], primary, false, undefined, undefined,
      [{ quote: '门口的旧风铃', category: 'object-origin', note: '写作方申报的新发明' }]
    )
    expect(withInventions.messages[0].content).toContain('【待裁新发明】')
    expect(withInventions.messages[0].content).toContain('adopt')
    expect(request.messages[0].content).toContain('本轮没有待裁新发明，不得输出 inventionRulings')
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
      changes: ['发现划痕'],
      claims: []
    }, decision, buildChapterAuthorityIndex(chapter.index, [], []), primary)
    const prompt = request.messages[0].content

    expect(prompt).toContain('mustHappen、foreshadowActions、endingState 与 hook 必须全部保留或落实')
    expect(prompt).toContain('revisionReceipts 必须与砚秋裁决 requiredRevisions 的 code 逐项一一对应')
    expect(prompt).toContain('若裁决未要求扩写，修订后不得无故长于当前')
    expect(prompt).toContain('不得照抄 evidence 或 instruction 中作为反例引用的禁用句式')
    expect(request.system).toContain('全局文风规则')
    expect(prompt).toContain('RESTORE_RUST_EVIDENCE')
    expect(prompt).toContain('返修后正文中落实该指令的具体句子或事件')
  })

  it('砚秋要求压缩时把章节上限写入返修契约', () => {
    const chapter = SPIKE_SAMPLE_BOOK.chapters[3]
    const request = buildRevisionRequest(chapter.index, {
      chapterIndex: chapter.index,
      title: chapter.title,
      globalPosition: '关键行动章',
      objective: chapter.objective,
      openingState: chapter.openingState,
      endingState: chapter.endingState,
      mustHappen: chapter.mustHappen,
      forbiddenFacts: chapter.forbiddenFactIds,
      characterBoundaries: [],
      foreshadowActions: [],
      hook: chapter.hook
    }, {
      chapterIndex: chapter.index,
      title: chapter.title,
      chapter: '动作推进。'.repeat(1_000),
      summary: '关键行动',
      changes: ['逃出站台'],
      claims: []
    }, {
      chapterIndex: chapter.index,
      approved: false,
      summary: '正文超长',
      requiredRevisions: [{
        code: 'CHAPTER_LENGTH_OVER_BUDGET',
        target: '完整正文',
        evidence: '正文超出目标',
        instruction: '压缩重复解释'
      }],
      retainedStrengths: ['事件链完整']
    }, buildChapterAuthorityIndex(chapter.index, [], []), primary)

    expect(request.messages[0].content).toContain('本次不得超过 3920 字符')
    expect(request.messages[0].content).toContain('超出即视为返修未执行')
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
      claims: [],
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
    }, text, decision, buildChapterAuthorityIndex(chapter.index, [], []), primary, {
      ...decision,
      summary: '回执与正文不一致'
    })
    expect(repair.messages[0].content).toContain('【返修合规核验】')
    expect(repair.messages[0].content).toContain('回执与正文不一致')
  })

  it('终末句式清污只点名硬闸违例句并要求其余逐字保留', () => {
    const chapter = SPIKE_SAMPLE_BOOK.chapters[0]
    const request = buildTerminalStyleRepairRequest(chapter.index, {
      chapterIndex: chapter.index,
      title: chapter.title,
      chapter: '完整正文。'.repeat(400),
      summary: '留下锈样',
      changes: ['保存锈样'],
      claims: [],
      revisionReceipts: [{ code: 'KNOWLEDGE_BOUNDARY', applied: true, evidence: '只保留锈迹表象' }]
    }, [{
      severity: 'high',
      code: 'AI_CONTRAST_FRAME',
      evidence: '他不是命运的旁观者，而是亲手记下锈色的人',
      message: '出现全局风格规则禁止的否定纠正句式或拆句变体',
      fix: '直接陈述观察、动作或判断，不使用否定再转折的解释框架'
    }], primary)
    const prompt = request.messages[0].content

    expect(request.system).toContain('终末句式清污')
    expect(prompt).toContain('【硬闸违例句】')
    expect(prompt).toContain('AI_CONTRAST_FRAME')
    expect(prompt).toContain('他不是命运的旁观者，而是亲手记下锈色的人')
    expect(prompt).toContain('直接陈述观察、动作或判断')
    expect(prompt).toContain('未点名的句子逐字照录，一字不改')
    expect(prompt).toContain('不得出现"不是……而是……"')
    // 清污不是返修：不得携带砚秋裁决块，输出结构不含 revisionReceipts
    expect(prompt).not.toContain('【砚秋裁决】')
    expect(prompt.split('【输出结构】')[1]).not.toContain('revisionReceipts')
  })

  it('终末对账清污给出三条处置出路并要求其余逐字保留', () => {
    const chapter = SPIKE_SAMPLE_BOOK.chapters[0]
    const request = buildTerminalClaimRepairRequest(chapter.index, {
      chapterIndex: chapter.index,
      title: chapter.title,
      chapter: '完整正文。'.repeat(400),
      summary: '留下锈样',
      changes: ['保存锈样'],
      claims: []
    }, [{
      severity: 'high',
      code: 'UNDECLARED_UNSOURCED_CLAIM',
      evidence: '旧客运站停运三年了',
      message: '正文包含未申报且无权威来源的具体主张（权威来源中没有该细节）',
      fix: '删除该主张、改为当场可观察事实，或由写作方显式申报为新发明交砚秋裁决'
    }], buildChapterAuthorityIndex(chapter.index, [], []), primary)
    const prompt = request.messages[0].content

    expect(request.system).toContain('终末对账清污')
    expect(prompt).toContain('【未决无来源主张】')
    expect(prompt).toContain('UNDECLARED_UNSOURCED_CLAIM')
    expect(prompt).toContain('旧客运站停运三年了')
    // 三条出路：删除 / 改写为有来源表述 / 显式申报新发明
    expect(prompt).toContain('优先删除 evidence 点名的句子')
    expect(prompt).toContain('newInvention: true')
    expect(prompt).toContain('【可引用事实来源（封闭集合）】')
    expect(prompt).toContain('未点名的句子逐字照录，一字不改')
    // sourceRef 挂靠铁律：逐字核对、禁止挂靠相近来源，并给泛化正误对照例
    expect(prompt).toContain('程序对账逐字核对来源，相近不算数')
    expect(prompt).toContain('禁止挂靠相近来源')
    expect(prompt).toContain('巷口有一家修表铺')
    // 情节支推断首选 newInvention 申报，不为留它而挂靠来源
    expect(prompt).toContain('情节支推断首选申报')
    expect(prompt).toContain('首选原样保留并 newInvention: true 申报')
    // 清污不是返修：不得携带砚秋裁决块，输出结构不含 revisionReceipts
    expect(prompt).not.toContain('【砚秋裁决】')
    expect(prompt.split('【输出结构】')[1]).not.toContain('revisionReceipts')
  })
})
