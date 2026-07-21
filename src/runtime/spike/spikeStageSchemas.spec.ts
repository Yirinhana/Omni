import { describe, expect, it } from 'vitest'
import type { StructuredValidator } from '@/utils/structuredResultAdapter'
import { buildChapterAuthorityIndex } from './spikeClaimLedger'
import { SPIKE_SAMPLE_BOOK, briefForbiddenMarkers } from './spikeSample'
import {
  chapterBriefValidator,
  chapterBriefPatchValidator,
  chapterTextValidator,
  decisionVerificationValidator,
  groundingAuditValidator,
  mergeInstructionLeakGuard,
  mergeWithInventionsValidator,
  preflightReviewValidator,
  revisionTextValidator,
  revisionComplianceValidator,
  reviewMergeValidator,
  reviewValidator,
  roleSimulationValidator,
  withLeakMarkerGuard,
  type ReviewMergeArtifact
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
      changes: ['获得磁带'],
      claims: []
    }).ok).toBe(true)

    const short = validator({
      chapterIndex: 3,
      title: '没有编号的站台',
      chapter: '略。',
      summary: '无',
      changes: ['无'],
      claims: []
    })
    expect(short.ok).toBe(false)
    if (!short.ok) expect(short.issues.some(issue => issue.message.includes('截断'))).toBe(true)

    expect(chapterTextValidator(3, '没有编号的站台', 4)({
      chapterIndex: 3,
      title: '没有编号的站台',
      chapter: '甲 乙\n\n丙',
      summary: '空白不计入长度。',
      changes: ['无'],
      claims: []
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
      changes: ['补回锈粉证据'],
      claims: []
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
    const softReject = reviewValidator(4, 'continuity')({
      chapterIndex: 4,
      dimension: 'continuity',
      approved: false,
      summary: '不连贯',
      findings: [],
      requiredRevisions: [],
      globalImpact: '角色关系断裂'
    })
    expect(softReject.ok).toBe(true)
    if (softReject.ok) {
      expect(softReject.value.approved).toBe(true)
      expect(softReject.value.requiredRevisions).toEqual([])
    }

    const mediumOnlyReject = reviewValidator(4, 'continuity')({
      chapterIndex: 4,
      dimension: 'continuity',
      approved: false,
      summary: '有些小问题',
      findings: [{ severity: 'medium', code: 'PACING_SOFT', evidence: '第三段', message: '节奏略缓', fix: '压缩' }],
      requiredRevisions: ['压缩第三段'],
      globalImpact: '无'
    })
    expect(mediumOnlyReject.ok).toBe(true)
    if (mediumOnlyReject.ok) {
      expect(mediumOnlyReject.value.approved).toBe(true)
      expect(mediumOnlyReject.value.findings).toHaveLength(1)
      expect(mediumOnlyReject.value.requiredRevisions).toEqual([])
    }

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

describe('claims on chapter text artifacts', () => {
  const authority = buildChapterAuthorityIndex(1, [], [])
  const base = {
    chapterIndex: 1, title: '每天生锈的钥匙',
    chapter: '林砚发现钥匙重新生锈。'.repeat(200), summary: '摘要', changes: ['变化']
  }

  it('缺 claims 字段被拒', () => {
    const result = chapterTextValidator(1, '每天生锈的钥匙', 100, authority)(base)
    expect(result.ok).toBe(false)
  })

  it('claims 引用有效来源时通过', () => {
    const result = chapterTextValidator(1, '每天生锈的钥匙', 100, authority)({
      ...base,
      claims: [{ quote: '钥匙重新生锈', category: 'object-origin', sourceRefs: ['fact:rusting-key'] }]
    })
    expect(result.ok).toBe(true)
  })

  it('不传 authority 时仍要求 claims 是数组', () => {
    expect(chapterTextValidator(1, '每天生锈的钥匙', 100)(base).ok).toBe(false)
    expect(chapterTextValidator(1, '每天生锈的钥匙', 100)({ ...base, claims: [] }).ok).toBe(true)
  })

  it('写作侧个别申报走样只剔除该条，过半走样才整件打回', () => {
    const good = { quote: '钥匙重新生锈', category: 'object-origin', sourceRefs: ['fact:rusting-key'] }
    const bad = { quote: '他用WD-40擦过凹槽', category: 'past-event', sourceRefs: ['fact:rusting-key'] }
    const mixed = chapterTextValidator(1, '每天生锈的钥匙', 100, authority)({ ...base, claims: [good, good, bad] })
    expect(mixed.ok).toBe(true)
    if (mixed.ok) expect(mixed.value.claims).toHaveLength(2)
    const mostlyBad = chapterTextValidator(1, '每天生锈的钥匙', 100, authority)({ ...base, claims: [good, bad, bad] })
    expect(mostlyBad.ok).toBe(false)
  })
})

describe('groundingAuditValidator', () => {
  const authority = buildChapterAuthorityIndex(1, [], [])
  const text = '林砚确认钥匙每天清晨重新长出薄锈。'
  const validate = groundingAuditValidator(1, authority, text, ['回声井', '索引合金'])

  it('合法提取通过', () => {
    expect(validate({
      chapterIndex: 1,
      extractedClaims: [{ quote: '钥匙每天清晨重新长出薄锈', category: 'object-origin', verdict: 'sourced', sourceRefs: ['fact:rusting-key'], note: '权威事实' }],
      summary: '正文主张均已核对'
    }).ok).toBe(true)
  })

  it('个别引证走样只剔除该条，其余逐字条目保留（整件否决的收敛性修复）', () => {
    const result = validate({
      chapterIndex: 1,
      extractedClaims: [
        { quote: '钥匙每天清晨重新长出薄锈', category: 'object-origin', verdict: 'sourced', sourceRefs: ['fact:rusting-key'], note: '权威事实' },
        { quote: '林砚确认钥匙', category: 'object-origin', verdict: 'sourced', sourceRefs: ['fact:rusting-key'], note: '正文原句' },
        { quote: '他用WD-40擦过凹槽', category: 'past-event', verdict: 'unsourced', sourceRefs: [], note: '引证走样' }
      ],
      summary: '共提取三条'
    })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.extractedClaims).toHaveLength(2)
  })

  it('引证不在正文、sourced 无来源、unsourced 携带来源的单条一律剔除不阻断', () => {
    for (const claim of [
      { quote: '他用WD-40擦过凹槽', category: 'past-event', verdict: 'unsourced', sourceRefs: [], note: '无来源' },
      { quote: '钥匙每天清晨重新长出薄锈', category: 'object-origin', verdict: 'sourced', sourceRefs: [], note: 'x' },
      { quote: '钥匙每天清晨重新长出薄锈', category: 'object-origin', verdict: 'unsourced', sourceRefs: ['fact:rusting-key'], note: 'x' }
    ]) {
      const result = validate({ chapterIndex: 1, extractedClaims: [claim], summary: 'x' })
      expect(result.ok).toBe(true)
      if (result.ok) expect(result.value.extractedClaims).toHaveLength(0)
    }
  })

  it('输出命中泄露标记被拒（杀 globalImpact 泄露路径）', () => {
    expect(validate({
      chapterIndex: 1,
      extractedClaims: [],
      summary: '钥匙由回声井索引合金制成，均有来源'
    }).ok).toBe(false)
  })
})

describe('mergeWithInventionsValidator', () => {
  const pending = [{ quote: '门口的旧风铃', category: 'object-origin' as const, note: '' }]
  const base = { chapterIndex: 1, approved: true, summary: '通过', requiredRevisions: [], retainedStrengths: ['优点'] }

  it('待裁发明必须逐条裁决，缺项被拒', () => {
    expect(mergeWithInventionsValidator(1, pending)(base).ok).toBe(false)
    expect(mergeWithInventionsValidator(1, pending)({
      ...base,
      inventionRulings: [{ quote: '门口的旧风铃', ruling: 'adopt', reason: '无害' }]
    }).ok).toBe(true)
  })

  it('无待裁发明时不得输出 rulings', () => {
    expect(mergeWithInventionsValidator(1, [])({
      ...base,
      inventionRulings: [{ quote: '幻觉', ruling: 'adopt', reason: 'x' }]
    }).ok).toBe(false)
    expect(mergeWithInventionsValidator(1, [])(base).ok).toBe(true)
  })

  it('多裁或重复裁决被拒', () => {
    expect(mergeWithInventionsValidator(1, pending)({
      ...base,
      inventionRulings: [
        { quote: '门口的旧风铃', ruling: 'adopt', reason: '无害' },
        { quote: '不存在的发明', ruling: 'remove', reason: 'x' }
      ]
    }).ok).toBe(false)
  })
})

describe('withLeakMarkerGuard', () => {
  it('包装后的校验器拦截含泄露标记的输出', () => {
    const inner: StructuredValidator<{ note: string }> = value => ({ ok: true, value: value as { note: string } })
    const guarded = withLeakMarkerGuard(inner, ['活体锚'])
    expect(guarded({ note: '林晚被固定在井底充当活体锚' }).ok).toBe(false)
    expect(guarded({ note: '正常内容' }).ok).toBe(true)
  })
})

describe('revision removedQuotes', () => {
  it('被裁移除的引证仍在返修稿中即拒', () => {
    const validate = revisionTextValidator(1, '每天生锈的钥匙', 100, ['REMOVE_INVENTION_1'], undefined, ['藏青色外套'])
    const artifact = {
      chapterIndex: 1, title: '每天生锈的钥匙',
      chapter: '她穿着藏青色外套离开。'.repeat(60), summary: 'x', changes: ['x'], claims: [],
      revisionReceipts: [{ code: 'REMOVE_INVENTION_1', applied: true, evidence: '已删除外套描写' }]
    }
    expect(validate(artifact).ok).toBe(false)
  })

  it('引证已删除时通过', () => {
    const validate = revisionTextValidator(1, '每天生锈的钥匙', 100, ['REMOVE_INVENTION_1'], undefined, ['藏青色外套'])
    const artifact = {
      chapterIndex: 1, title: '每天生锈的钥匙',
      chapter: '她转身离开修复铺。'.repeat(60), summary: 'x', changes: ['x'], claims: [],
      revisionReceipts: [{ code: 'REMOVE_INVENTION_1', applied: true, evidence: '已删除外套描写' }]
    }
    expect(validate(artifact).ok).toBe(true)
  })
})

describe('砚秋思考 deliberation 拟人化字段', () => {
  const base = { chapterIndex: 3, approved: true, summary: '可提交', requiredRevisions: [], retainedStrengths: ['物证链清楚'] }

  it('缺省 deliberation 不阻断（收敛安全）', () => {
    expect(reviewMergeValidator(3)(base).ok).toBe(true)
  })

  it('给出非空 deliberation 时通过并保留', () => {
    const result = reviewMergeValidator(3)({ ...base, deliberation: '小女子读到这处影像，心里咯噔一下，写得好。' })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.deliberation).toContain('小女子')
  })

  it('deliberation 为空串或非字符串时拒绝', () => {
    expect(reviewMergeValidator(3)({ ...base, deliberation: '   ' }).ok).toBe(false)
    expect(reviewMergeValidator(3)({ ...base, deliberation: 123 }).ok).toBe(false)
  })
})

describe('mergeInstructionLeakGuard（裁决泄露闸窄域版）', () => {
  // 数据驱动标记：样书中本章不可公开的事实标记与未登场角色名，不写死具体内容
  const markers = briefForbiddenMarkers(1)
  const lockedFactMarker = markers
    .find(marker => !SPIKE_SAMPLE_BOOK.characters.some(character => character.name === marker))!
  const guard = mergeInstructionLeakGuard(reviewMergeValidator(1), markers)
  const decision = (overrides: Partial<ReviewMergeArtifact>): ReviewMergeArtifact => ({
    chapterIndex: 1,
    approved: false,
    summary: '返修后仍有信息边界风险',
    requiredRevisions: [{
      code: 'KNOWLEDGE_BOUNDARY',
      target: '异常解释',
      evidence: '解释超出本章证据',
      instruction: '只保留锈迹表象'
    }],
    retainedStrengths: ['物证链清楚'],
    ...overrides
  })

  it('deliberation 与 summary 触及锁定标记不拦（她的思考可以触及谜底）', () => {
    const result = guard(decision({
      summary: `必须直面${lockedFactMarker}的含义才能裁断`,
      deliberation: `小女子心知这章绕不开${lockedFactMarker}，但指令里只字不能提。`
    }))
    expect(result.ok).toBe(true)
  })

  it('返修指令 instruction 含锁定标记时打回，并指明改的是指令字段', () => {
    const result = guard(decision({
      requiredRevisions: [{
        code: 'KNOWLEDGE_BOUNDARY',
        target: '异常解释',
        evidence: '解释超出本章证据',
        instruction: `直接写出${lockedFactMarker}的来历`
      }]
    }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues[0].message).toContain('返修指令或新发明登记文本中出现本章不可公开标记')
      expect(result.issues[0].message).toContain(lockedFactMarker)
    }
  })

  it('新发明登记 quote 含锁定标记时打回（adopt 后会进 canon）', () => {
    const result = guard(decision({
      inventionRulings: [{ quote: `关于${lockedFactMarker}的设定`, ruling: 'adopt', reason: '无害' }]
    }))
    expect(result.ok).toBe(false)
  })
})
