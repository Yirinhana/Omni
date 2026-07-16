import { describe, expect, it } from 'vitest'
import {
  chapterBriefValidator,
  chapterBriefPatchValidator,
  chapterTextValidator,
  decisionVerificationValidator,
  preflightReviewValidator,
  revisionTextValidator,
  revisionComplianceValidator,
  reviewMergeValidator,
  reviewValidator,
  roleSimulationValidator
} from './spikeStageSchemas'

describe('spike stage schemas', () => {
  it('写前纠偏只接受可变 Brief 字段补丁', () => {
    expect(chapterBriefPatchValidator(2)({
      chapterIndex: 2,
      globalPosition: '第二章对话验证',
      foreshadowActions: ['周弥只公开多次，不公开十三次']
    }).ok).toBe(true)

    expect(chapterBriefPatchValidator(2)({
      chapterIndex: 2,
      globalPosition: '第二章对话验证',
      foreshadowActions: [],
      mustHappen: ['擅自增加硬事件']
    }).ok).toBe(false)

    expect(chapterBriefPatchValidator(1, { forbiddenMarkers: ['封闭站台', '周弥'] })({
      chapterIndex: 1,
      globalPosition: '开篇后与周弥协作',
      foreshadowActions: ['后续进入封闭站台']
    }).ok).toBe(false)

    expect(chapterBriefPatchValidator(2)({
      chapterIndex: 2,
      globalPosition: '第二章对话验证',
      foreshadowActions: ['一', '二', '三', '四', '五', '六']
    }).ok).toBe(false)

    expect(chapterBriefPatchValidator(1)({
      chapterIndex: 1,
      globalPosition: '第一章建立地点线索',
      foreshadowActions: ['第二章立即前往旧客运站']
    }).ok).toBe(false)
  })

  it('接受完整 ChapterBrief，拒绝缺失角色知识边界', () => {
    const valid = {
      chapterIndex: 1,
      title: '每天生锈的钥匙',
      globalPosition: '第一卷开端',
      objective: '得到客运站线索',
      openingState: '钥匙重新生锈',
      endingState: '前往客运站',
      mustHappen: ['确认锈层时间'],
      forbiddenFacts: ['不得解释钥匙机制'],
      characterBoundaries: [{ roleId: 'lin-yan', knows: ['钥匙生锈'], mustNotAssume: ['城市真相'] }],
      foreshadowActions: ['玻璃里第二个人影'],
      hook: '第二个人影出现'
    }
    expect(chapterBriefValidator(1, '每天生锈的钥匙')(valid).ok).toBe(true)

    const boundaryMismatch = chapterBriefValidator(1, '每天生锈的钥匙', {
      characterBoundaries: [{ roleId: 'lin-yan', knows: ['固定知识'], mustNotAssume: ['固定边界'] }]
    })(valid)
    expect(boundaryMismatch.ok).toBe(false)

    const invalid = structuredClone(valid)
    invalid.characterBoundaries[0].mustNotAssume = []
    const result = chapterBriefValidator(1, '每天生锈的钥匙')(invalid)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.issues[0].path).toContain('mustNotAssume')
  })

  it('角色推演必须给出动机链与保留未知', () => {
    const simulation = {
      chapterIndex: 2,
      roleId: 'zhou-mi',
      immediateGoal: '核对无名记录',
      emotion: '担心但克制',
      knowledgeRefsUsed: ['fact:archive-anomaly'],
      unknownsPreserved: ['林晚是否真实存在'],
      actions: [{ action: '展示记录', motive: '交换证据', trigger: '看到第二只碗', expectedConsequence: '林砚提供物证' }],
      unacceptableActions: ['直接认定超自然'],
      dialogueIntent: '逼林砚给出可验证信息'
    }
    const result = roleSimulationValidator(2, 'zhou-mi')(simulation)
    expect(result.ok).toBe(true)

    expect(roleSimulationValidator(2, 'zhou-mi', {
      authorizedPrecisionText: '第二章允许展示多次访问，不公开具体次数'
    })({
      ...simulation,
      actions: [{ ...simulation.actions[0], action: '用40倍放大镜检查记录' }]
    }).ok).toBe(false)

    expect(roleSimulationValidator(2, 'zhou-mi', {
      authorizedPrecisionText: '固定契约允许十秒断电'
    })({
      ...simulation,
      actions: [{ ...simulation.actions[0], action: '等待十秒后行动' }]
    }).ok).toBe(true)
  })

  it('严格覆盖参与角色与禁揭事实，并拒绝角色使用知识包外事实', () => {
    const brief = {
      chapterIndex: 2,
      title: '第二章',
      globalPosition: '开端',
      objective: '查证',
      openingState: '早餐铺',
      endingState: '决定同行',
      mustHappen: ['展示记录'],
      forbiddenFacts: ['locked-a'],
      characterBoundaries: [{ roleId: 'hero', knows: ['线索'], mustNotAssume: ['真相'] }],
      foreshadowActions: [],
      hook: '口误'
    }
    expect(chapterBriefValidator(2, '第二章', {
      forbiddenFactIds: ['locked-a'],
      participantRoleIds: ['hero', 'rival']
    })(brief).ok).toBe(false)

    const simulation = {
      chapterIndex: 2,
      roleId: 'hero',
      immediateGoal: '找证据',
      emotion: '戒备',
      knowledgeRefsUsed: ['fact:outside-packet'],
      unknownsPreserved: ['原因'],
      actions: [{ action: '询问', motive: '查证', trigger: '异常', expectedConsequence: '得到回答' }],
      unacceptableActions: ['猜中真相'],
      dialogueIntent: '查证'
    }
    expect(roleSimulationValidator(2, 'hero', {
      allowedKnowledgeRefs: ['fact:known'],
      forbiddenMarkers: ['隐藏真相']
    })(simulation).ok).toBe(false)

    simulation.knowledgeRefsUsed = ['fact:known']
    expect(roleSimulationValidator(2, 'hero', {
      allowedKnowledgeRefs: ['fact:known']
    })({ ...simulation, knownFactsUsed: ['已知事实'] }).ok).toBe(false)
    simulation.dialogueIntent = '追问隐藏真相'
    expect(roleSimulationValidator(2, 'hero', {
      allowedKnowledgeRefs: ['fact:known'],
      forbiddenMarkers: ['隐藏真相']
    })(simulation).ok).toBe(false)
  })

  it('正文必须匹配章节与标题并达到最低长度', () => {
    const validator = chapterTextValidator(3, '没有编号的站台', 20)
    expect(validator({
      chapterIndex: 3,
      title: '没有编号的站台',
      chapter: '夜班灯一盏盏熄下去。林砚沿着锈粉走到封闭站台门前。',
      summary: '三人找到磁带。',
      changes: ['获得磁带']
    }).ok).toBe(true)

    const short = validator({
      chapterIndex: 3,
      title: '没有编号的站台',
      chapter: '略。',
      summary: '无',
      changes: ['无']
    })
    expect(short.ok).toBe(false)
    if (!short.ok) expect(short.issues.some(issue => issue.message.includes('截断'))).toBe(true)

    expect(chapterTextValidator(3, '没有编号的站台', 4)({
      chapterIndex: 3,
      title: '没有编号的站台',
      chapter: '甲 乙\n\n丙',
      summary: '空白不计入长度。',
      changes: ['无']
    }).ok).toBe(false)
  })

  it('返修正文必须逐条执行砚秋裁决并提供唯一回执', () => {
    const validator = revisionTextValidator(3, '没有编号的站台', 4, [
      'RESTORE_RUST_EVIDENCE',
      'PRESERVE_KNOWLEDGE_BOUNDARY'
    ])
    const base = {
      chapterIndex: 3,
      title: '没有编号的站台',
      chapter: '林砚先看见锈粉，再把结论压回疑问。',
      summary: '锈粉补全证据链。',
      changes: ['补回锈粉证据']
    }

    expect(validator({
      ...base,
      revisionReceipts: [{
        code: 'RESTORE_RUST_EVIDENCE',
        applied: true,
        evidence: '林砚先看见锈粉'
      }]
    }).ok).toBe(false)

    expect(validator({
      ...base,
      revisionReceipts: [
        { code: 'RESTORE_RUST_EVIDENCE', applied: false, evidence: '仍待处理' },
        { code: 'PRESERVE_KNOWLEDGE_BOUNDARY', applied: true, evidence: '把结论压回疑问' }
      ]
    }).ok).toBe(false)

    expect(validator({
      ...base,
      revisionReceipts: [
        { code: 'RESTORE_RUST_EVIDENCE', applied: true, evidence: '第一处锈粉' },
        { code: 'RESTORE_RUST_EVIDENCE', applied: true, evidence: '第二处锈粉' }
      ]
    }).ok).toBe(false)

    expect(validator({
      ...base,
      revisionReceipts: [
        { code: 'RESTORE_RUST_EVIDENCE', applied: true, evidence: '林砚先看见锈粉' },
        { code: 'PRESERVE_KNOWLEDGE_BOUNDARY', applied: true, evidence: '把结论压回疑问' },
        { code: 'UNEXPECTED_REVISION', applied: true, evidence: '额外改写' }
      ]
    }).ok).toBe(false)

    expect(validator({
      ...base,
      revisionReceipts: [
        {
          code: 'RESTORE_RUST_EVIDENCE',
          applied: true,
          evidence: '返修后正文中落实该指令的具体句子或事件'
        },
        { code: 'PRESERVE_KNOWLEDGE_BOUNDARY', applied: true, evidence: '把结论压回疑问' }
      ]
    }).ok).toBe(false)

    expect(validator({
      ...base,
      revisionReceipts: [
        { code: 'RESTORE_RUST_EVIDENCE', applied: true, evidence: '林砚先看见锈粉' },
        { code: 'PRESERVE_KNOWLEDGE_BOUNDARY', applied: true, evidence: '把结论压回疑问' }
      ]
    }).ok).toBe(true)

    expect(revisionTextValidator(3, '没有编号的站台', 4, [])({
      ...base,
      revisionReceipts: [{ code: 'UNEXPECTED_REVISION', applied: true, evidence: '额外改写' }]
    }).ok).toBe(false)
  })

  it('审查不通过时必须给证据和定向修法', () => {
    const invalid = reviewValidator(4, 'continuity')({
      chapterIndex: 4,
      dimension: 'continuity',
      approved: false,
      summary: '不连贯',
      findings: [],
      requiredRevisions: [],
      globalImpact: '角色关系断裂'
    })
    expect(invalid.ok).toBe(false)

    const valid = reviewValidator(4, 'continuity')({
      chapterIndex: 4,
      dimension: 'continuity',
      approved: false,
      summary: '周弥无故开枪',
      findings: [{ severity: 'high', code: 'ROLE_LOGIC', evidence: '第八段直接拔枪', message: '违反其执法边界', fix: '改为亮证拖延' }],
      requiredRevisions: ['把开枪改为亮证拖延'],
      globalImpact: '修正后不影响后续逃生'
    })
    expect(valid.ok).toBe(true)

    const placeholder = reviewValidator(4, 'continuity')({
      chapterIndex: 4,
      dimension: 'continuity',
      approved: false,
      summary: '存在问题',
      findings: [{ severity: 'high', code: 'stable-code', evidence: '第八段', message: '问题', fix: '修复' }],
      requiredRevisions: ['修复第八段'],
      globalImpact: '无'
    })
    expect(placeholder.ok).toBe(false)

    expect(reviewValidator(1, 'reader')({
      chapterIndex: 1,
      dimension: 'reader',
      approved: true,
      summary: '声称问题已修好',
      findings: [{ severity: 'high', code: 'EVIDENCE_GAP', evidence: '只看见14却认定314', message: '证据断裂', fix: '补足数字' }],
      requiredRevisions: ['补足314证据'],
      globalImpact: '无法可信推进'
    }).ok).toBe(false)
  })

  it('写前阻断只能落到可变 Brief 字段', () => {
    const fixedContractFinding = {
      chapterIndex: 1,
      dimension: 'preflight',
      approved: false,
      summary: '要求修改固定契约',
      findings: [{
        severity: 'high',
        code: 'FIXED_CONTRACT_CHANGE',
        evidence: 'openingState 与 mustHappen 重复',
        message: '固定字段需要调整',
        fix: '删除 mustHappen'
      }],
      requiredRevisions: ['修改 openingState'],
      globalImpact: '无'
    }
    expect(preflightReviewValidator(1)(fixedContractFinding).ok).toBe(false)

    const mutableFinding = {
      ...fixedContractFinding,
      summary: 'Brief 新增了无来源道具',
      findings: [{
        severity: 'high',
        code: 'UNSUPPORTED_PROP',
        evidence: 'foreshadowActions[1]: 新增没有来源的丝带',
        message: '权威输入中没有丝带',
        fix: '删除该伏笔动作'
      }],
      requiredRevisions: ['从 foreshadowActions 删除无来源丝带']
    }
    expect(preflightReviewValidator(1)(mutableFinding).ok).toBe(true)
  })

  it('汇合结果不通过时必须形成可执行返修条目', () => {
    const result = reviewMergeValidator(5)({
      chapterIndex: 5,
      approved: false,
      summary: '需要隐藏终局机制',
      requiredRevisions: [{ code: 'KNOWLEDGE_LEAK', target: '磁带对白', evidence: '直接说出缓冲日', instruction: '只保留“第十三天交接”名词' }],
      retainedStrengths: ['母亲声音损失承接自然']
    })
    expect(result.ok).toBe(true)

    const placeholder = reviewMergeValidator(5)({
      chapterIndex: 5,
      approved: false,
      summary: '需要修订',
      requiredRevisions: [{ code: 'EXAMPLE_ISSUE_DO_NOT_COPY', target: '正文', evidence: '原文', instruction: '修订' }],
      retainedStrengths: ['结构']
    })
    expect(placeholder.ok).toBe(false)
  })

  it('裁决核验使用独立契约，不要求正文优点清单', () => {
    const fallbackResult = {
      chapterIndex: 3,
      approved: true,
      summary: '裁决已覆盖全部有效阻断项。',
      requiredRevisions: []
    }

    expect(decisionVerificationValidator(3)(fallbackResult).ok).toBe(true)
    expect(reviewMergeValidator(3)(fallbackResult).ok).toBe(false)
    expect(decisionVerificationValidator(3)({
      ...fallbackResult,
      requiredRevisions: [{
        code: 'DECISION_OMISSION_EVIDENCE',
        target: '原裁决',
        evidence: '原裁决遗漏一项高危证据',
        instruction: '补充裁决理由'
      }]
    }).ok).toBe(false)
  })

  it('返修合规核验只能引用原始裁决编码', () => {
    const validator = revisionComplianceValidator(2, ['REMOVE_DAD_KNOWLEDGE'])
    expect(validator({
      chapterIndex: 2,
      approved: false,
      summary: '原裁决尚未落实',
      requiredRevisions: [{
        code: 'REMOVE_DAD_KNOWLEDGE',
        target: '父亲用手习惯',
        evidence: '正文仍有相关推断',
        instruction: '按原裁决删除'
      }],
      retainedStrengths: ['其余内容未动']
    }).ok).toBe(true)

    expect(validator({
      chapterIndex: 2,
      approved: false,
      summary: '发明了新问题',
      requiredRevisions: [{
        code: 'NEW_STYLE_ISSUE',
        target: '全文',
        evidence: '新意见',
        instruction: '额外重写'
      }],
      retainedStrengths: ['原裁决']
    }).ok).toBe(false)

    expect(validator({
      chapterIndex: 2,
      approved: true,
      summary: '自相矛盾',
      requiredRevisions: [{
        code: 'REMOVE_DAD_KNOWLEDGE',
        target: '父亲用手习惯',
        evidence: '仍未删除',
        instruction: '继续删除'
      }],
      retainedStrengths: ['其余内容未动']
    }).ok).toBe(false)
  })
})
