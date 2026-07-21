import type {
  StructuredValidation,
  StructuredValidationIssue,
  StructuredValidator
} from '@/utils/structuredResultAdapter'
import {
  CLAIM_CATEGORIES,
  normalizeForMatch,
  normalizeQuote,
  validateChapterClaims,
  type AuthorityIndex,
  type ChapterClaim,
  type ClaimCategory,
  type GroundingExtractedClaim,
  type PendingInvention
} from './spikeClaimLedger'
import { unsupportedPrecisionClaims } from './spikePrecision'

export type SpikeSeverity = 'blocker' | 'high' | 'medium' | 'low' | 'info'

export const REVISION_EVIDENCE_PLACEHOLDER = '返修后正文中落实该指令的具体句子或事件'

export interface SpikeFinding {
  severity: SpikeSeverity
  code: string
  evidence: string
  message: string
  fix: string
}

export interface ChapterBriefArtifact {
  chapterIndex: number
  title: string
  globalPosition: string
  objective: string
  openingState: string
  endingState: string
  mustHappen: string[]
  forbiddenFacts: string[]
  characterBoundaries: Array<{
    roleId: string
    knows: string[]
    mustNotAssume: string[]
  }>
  foreshadowActions: string[]
  hook: string
}

export interface ChapterBriefPatchArtifact {
  chapterIndex: number
  globalPosition: string
  foreshadowActions: string[]
}

export interface RoleSimulationArtifact {
  chapterIndex: number
  roleId: string
  immediateGoal: string
  emotion: string
  knowledgeRefsUsed: string[]
  unknownsPreserved: string[]
  actions: Array<{
    action: string
    motive: string
    trigger: string
    expectedConsequence: string
  }>
  unacceptableActions: string[]
  dialogueIntent: string
}

export interface RevisionReceipt {
  code: string
  applied: boolean
  evidence: string
}

export interface ChapterTextArtifact {
  chapterIndex: number
  title: string
  chapter: string
  summary: string
  changes: string[]
  claims: ChapterClaim[]
  revisionReceipts?: RevisionReceipt[]
}

export interface RevisionTextArtifact extends ChapterTextArtifact {
  revisionReceipts: RevisionReceipt[]
}

export type SpikeReviewDimension = 'preflight' | 'continuity' | 'supervision' | 'reader' | 'grounding'

export interface SpikeReviewArtifact {
  chapterIndex: number
  dimension: SpikeReviewDimension
  approved: boolean
  summary: string
  findings: SpikeFinding[]
  requiredRevisions: string[]
  globalImpact: string
}

export interface ReviewRevision {
  code: string
  target: string
  evidence: string
  instruction: string
}

export interface ReviewMergeArtifact {
  chapterIndex: number
  approved: boolean
  summary: string
  requiredRevisions: ReviewRevision[]
  retainedStrengths: string[]
  inventionRulings?: Array<{ quote: string; ruling: 'adopt' | 'remove'; reason: string }>
  /** 砚秋以听雪庐主人第一人称写下的读稿思考与创作取舍（表达层，体现人格，不参与确定性门禁）。 */
  deliberation?: string
}

export interface GroundingAuditArtifact {
  chapterIndex: number
  extractedClaims: GroundingExtractedClaim[]
  summary: string
}

export interface DecisionVerificationArtifact {
  chapterIndex: number
  approved: boolean
  summary: string
  requiredRevisions: ReviewRevision[]
}

export interface ChapterBriefExpectations {
  forbiddenFactIds?: string[]
  participantRoleIds?: string[]
  objective?: string
  openingState?: string
  endingState?: string
  mustHappen?: string[]
  hook?: string
  characterBoundaries?: ChapterBriefArtifact['characterBoundaries']
}

export interface RoleSimulationExpectations {
  allowedKnowledgeRefs?: string[]
  forbiddenMarkers?: string[]
  authorizedPrecisionText?: string
}

export interface ChapterBriefPatchExpectations {
  forbiddenMarkers?: string[]
}

export function chapterBriefPatchValidator(
  expectedChapter: number,
  expectations: ChapterBriefPatchExpectations = {}
): StructuredValidator<ChapterBriefPatchArtifact> {
  return value => {
    const issues: StructuredValidationIssue[] = []
    const data = expectObject(value, '$', issues)
    if (!data) return failed(issues)
    expectExactNumber(data.chapterIndex, expectedChapter, '$.chapterIndex', issues)
    expectNonEmptyString(data.globalPosition, '$.globalPosition', issues)
    const foreshadowActions = expectStringArray(data.foreshadowActions, '$.foreshadowActions', issues, false)
    if (foreshadowActions.length > 5) {
      issue(issues, '$.foreshadowActions', '单章新增伏笔行动不得超过 5 项，避免线索堆叠稀释主事件')
    }
    const mutableText = [data.globalPosition, ...foreshadowActions]
      .filter(item => typeof item === 'string')
      .join('\n')
    for (const marker of expectations.forbiddenMarkers ?? []) {
      if (marker && mutableText.includes(marker)) {
        issue(issues, '$', `Brief 可变字段提前使用本章不可公开标记：${marker}`)
      }
    }
    for (const reference of futureChapterReferences(mutableText, expectedChapter)) {
      issue(issues, '$', `Brief 可变字段不得替未来章节写死排期：${reference}；只描述后续作用，不指定章节编号`)
    }
    for (const field of [
      'title', 'objective', 'openingState', 'endingState', 'mustHappen',
      'forbiddenFacts', 'characterBoundaries', 'hook'
    ]) {
      if (field in data) issue(issues, `$.${field}`, '写前纠偏补丁不得重写固定契约或角色边界')
    }
    return issues.length > 0 ? failed(issues) : passed(value as ChapterBriefPatchArtifact)
  }
}

export function chapterBriefValidator(
  expectedChapter: number,
  expectedTitle: string,
  expectations: ChapterBriefExpectations = {}
): StructuredValidator<ChapterBriefArtifact> {
  return value => {
    const issues: StructuredValidationIssue[] = []
    const data = expectObject(value, '$', issues)
    if (!data) return failed(issues)
    expectExactNumber(data.chapterIndex, expectedChapter, '$.chapterIndex', issues)
    expectExactString(data.title, expectedTitle, '$.title', issues)
    expectNonEmptyString(data.globalPosition, '$.globalPosition', issues)
    expectNonEmptyString(data.objective, '$.objective', issues)
    expectNonEmptyString(data.openingState, '$.openingState', issues)
    expectNonEmptyString(data.endingState, '$.endingState', issues)
    expectStringArray(data.mustHappen, '$.mustHappen', issues, true)
    expectStringArray(data.forbiddenFacts, '$.forbiddenFacts', issues, true)
    const foreshadowActions = expectStringArray(data.foreshadowActions, '$.foreshadowActions', issues, false)
    if (foreshadowActions.length > 5) {
      issue(issues, '$.foreshadowActions', '单章新增伏笔行动不得超过 5 项，避免线索堆叠稀释主事件')
    }
    expectNonEmptyString(data.hook, '$.hook', issues)
    if (expectations.objective !== undefined) {
      expectExactString(data.objective, expectations.objective, '$.objective', issues)
    }
    if (expectations.openingState !== undefined) {
      expectExactString(data.openingState, expectations.openingState, '$.openingState', issues)
    }
    if (expectations.endingState !== undefined) {
      expectExactString(data.endingState, expectations.endingState, '$.endingState', issues)
    }
    if (expectations.mustHappen && Array.isArray(data.mustHappen)) {
      expectExactSet(data.mustHappen, expectations.mustHappen, '$.mustHappen', issues)
    }
    if (expectations.hook !== undefined) {
      expectExactString(data.hook, expectations.hook, '$.hook', issues)
    }
    if (expectations.forbiddenFactIds && Array.isArray(data.forbiddenFacts)) {
      expectExactSet(data.forbiddenFacts, expectations.forbiddenFactIds, '$.forbiddenFacts', issues)
    }

    if (!Array.isArray(data.characterBoundaries) || data.characterBoundaries.length === 0) {
      issue(issues, '$.characterBoundaries', '必须是非空数组')
    } else {
      data.characterBoundaries.forEach((boundary, index) => {
        const item = expectObject(boundary, `$.characterBoundaries[${index}]`, issues)
        if (!item) return
        expectNonEmptyString(item.roleId, `$.characterBoundaries[${index}].roleId`, issues)
        expectStringArray(item.knows, `$.characterBoundaries[${index}].knows`, issues, true)
        expectStringArray(item.mustNotAssume, `$.characterBoundaries[${index}].mustNotAssume`, issues, true)
      })
      if (expectations.participantRoleIds) {
        const roleIds = data.characterBoundaries
          .map(boundary => expectObjectWithoutIssue(boundary)?.roleId)
          .filter((roleId): roleId is string => typeof roleId === 'string')
        expectExactSet(roleIds, expectations.participantRoleIds, '$.characterBoundaries[*].roleId', issues)
      }
      if (expectations.characterBoundaries) {
        const expectedByRole = new Map(expectations.characterBoundaries.map(boundary => [boundary.roleId, boundary]))
        data.characterBoundaries.forEach((boundary, index) => {
          const item = expectObjectWithoutIssue(boundary)
          const expected = typeof item?.roleId === 'string' ? expectedByRole.get(item.roleId) : undefined
          if (!item || !expected) return
          if (Array.isArray(item.knows)) {
            expectExactSet(item.knows, expected.knows, `$.characterBoundaries[${index}].knows`, issues)
          }
          if (Array.isArray(item.mustNotAssume)) {
            expectExactSet(item.mustNotAssume, expected.mustNotAssume, `$.characterBoundaries[${index}].mustNotAssume`, issues)
          }
        })
      }
    }
    return issues.length > 0 ? failed(issues) : passed(value as ChapterBriefArtifact)
  }
}

export function roleSimulationValidator(
  expectedChapter: number,
  expectedRoleId: string,
  expectations: RoleSimulationExpectations = {}
): StructuredValidator<RoleSimulationArtifact> {
  return value => {
    const issues: StructuredValidationIssue[] = []
    const data = expectObject(value, '$', issues)
    if (!data) return failed(issues)
    expectExactNumber(data.chapterIndex, expectedChapter, '$.chapterIndex', issues)
    expectExactString(data.roleId, expectedRoleId, '$.roleId', issues)
    expectNonEmptyString(data.immediateGoal, '$.immediateGoal', issues)
    expectNonEmptyString(data.emotion, '$.emotion', issues)
    expectStringArray(data.knowledgeRefsUsed, '$.knowledgeRefsUsed', issues, true)
    expectStringArray(data.unknownsPreserved, '$.unknownsPreserved', issues, true)
    expectStringArray(data.unacceptableActions, '$.unacceptableActions', issues, true)
    expectNonEmptyString(data.dialogueIntent, '$.dialogueIntent', issues)
    if ('knownFactsUsed' in data) {
      issue(issues, '$.knownFactsUsed', '旧字段已停用，必须改用 knowledgeRefsUsed')
    }
    if (expectations.allowedKnowledgeRefs && Array.isArray(data.knowledgeRefsUsed)) {
      data.knowledgeRefsUsed.forEach((ref, index) => {
        if (typeof ref === 'string' && !expectations.allowedKnowledgeRefs!.includes(ref)) {
          issue(issues, `$.knowledgeRefsUsed[${index}]`, '不得引用知识包之外的信息')
        }
      })
    }
    if (expectations.forbiddenMarkers) {
      const serialized = JSON.stringify(value)
      for (const marker of expectations.forbiddenMarkers) {
        if (marker && serialized.includes(marker)) issue(issues, '$', `出现禁止泄露标记：${marker}`)
      }
    }
    if (expectations.authorizedPrecisionText) {
      const unsupported = unsupportedPrecisionClaims(JSON.stringify(value), expectations.authorizedPrecisionText)
      if (unsupported.length > 0) {
        issue(issues, '$', `角色推演使用知识包与本章契约未授权的精确值：${[...new Set(unsupported)].join('、')}`)
      }
    }

    if (!Array.isArray(data.actions) || data.actions.length === 0) {
      issue(issues, '$.actions', '必须是非空数组')
    } else {
      data.actions.forEach((action, index) => {
        const item = expectObject(action, `$.actions[${index}]`, issues)
        if (!item) return
        for (const field of ['action', 'motive', 'trigger', 'expectedConsequence'] as const) {
          expectNonEmptyString(item[field], `$.actions[${index}].${field}`, issues)
        }
      })
    }
    return issues.length > 0 ? failed(issues) : passed(value as RoleSimulationArtifact)
  }
}

function futureChapterReferences(text: string, expectedChapter: number): string[] {
  const allowed = new Set([`第${expectedChapter}章`, `第${toChineseNumber(expectedChapter)}章`])
  return [...text.matchAll(/第(?:\d+|[零〇一二三四五六七八九十百]+)章/g)]
    .map(match => match[0])
    .filter(reference => !allowed.has(reference))
}

function toChineseNumber(value: number): string {
  const digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九']
  if (value < 10) return digits[value]
  if (value < 20) return `十${value % 10 === 0 ? '' : digits[value % 10]}`
  if (value < 100) return `${digits[Math.floor(value / 10)]}十${value % 10 === 0 ? '' : digits[value % 10]}`
  return String(value)
}

export function chapterTextValidator(
  expectedChapter: number,
  expectedTitle: string,
  minCharacters = 1200,
  authority?: AuthorityIndex
): StructuredValidator<ChapterTextArtifact> {
  return value => {
    const issues: StructuredValidationIssue[] = []
    const data = expectObject(value, '$', issues)
    if (!data) return failed(issues)
    expectExactNumber(data.chapterIndex, expectedChapter, '$.chapterIndex', issues)
    expectExactString(data.title, expectedTitle, '$.title', issues)
    const effectiveCharacters = typeof data.chapter === 'string' ? data.chapter.replace(/\s/g, '').length : 0
    if (effectiveCharacters < minCharacters) {
      issue(issues, '$.chapter', `正文不得少于 ${minCharacters} 字符，疑似截断或半成品`)
    }
    expectNonEmptyString(data.summary, '$.summary', issues)
    expectStringArray(data.changes, '$.changes', issues, true)
    let claims = data.claims as ChapterClaim[]
    if (!Array.isArray(data.claims)) {
      issue(issues, '$.claims', '必须是数组；无高风险主张时输出空数组')
    } else if (authority && typeof data.chapter === 'string') {
      // 与凭证提取同哲学：单条走样的申报剔除即等价"未申报"（凭证网兜底），过半走样才整件打回。
      const kept = data.claims.filter(claim => (
        validateChapterClaims([claim], data.chapter as string, authority).length === 0
      )) as ChapterClaim[]
      const dropped = data.claims.length - kept.length
      if (data.claims.length > 0 && dropped / data.claims.length > 0.5) {
        issue(issues, '$.claims', `超过一半申报条目（${dropped}/${data.claims.length}）引证走样或字段非法；quote 必须从正文原样复制`)
      }
      claims = kept
    }
    return issues.length > 0
      ? failed(issues)
      : passed({ ...(value as ChapterTextArtifact), claims })
  }
}

export function revisionTextValidator(
  expectedChapter: number,
  expectedTitle: string,
  minCharacters: number,
  requiredCodes: string[],
  authority?: AuthorityIndex,
  removedQuotes: string[] = []
): StructuredValidator<RevisionTextArtifact> {
  const validateChapter = chapterTextValidator(expectedChapter, expectedTitle, minCharacters, authority)
  return value => {
    const chapterResult = validateChapter(value)
    const issues: StructuredValidationIssue[] = chapterResult.ok ? [] : [...chapterResult.issues]
    const data = expectObject(value, '$', issues)
    if (!data) return failed(issues)

    if (typeof data.chapter === 'string') {
      const normalized = normalizeForMatch(data.chapter)
      for (const quote of removedQuotes) {
        if (quote && normalized.includes(normalizeForMatch(quote))) {
          issue(issues, '$.chapter', `砚秋已裁定移除的新发明仍在正文中：${quote}`)
        }
      }
    }

    if (!Array.isArray(data.revisionReceipts)) {
      issue(issues, '$.revisionReceipts', '必须是数组')
    } else {
      const codes: string[] = []
      data.revisionReceipts.forEach((receipt, index) => {
        const item = expectObject(receipt, `$.revisionReceipts[${index}]`, issues)
        if (!item) return
        expectNonEmptyString(item.code, `$.revisionReceipts[${index}].code`, issues)
        if (typeof item.code === 'string') codes.push(item.code)
        if (item.applied !== true) {
          issue(issues, `$.revisionReceipts[${index}].applied`, '必须为 true；未执行的裁决不得消耗返修轮次')
        }
        expectNonEmptyString(item.evidence, `$.revisionReceipts[${index}].evidence`, issues)
        if (typeof item.evidence === 'string' && item.evidence.trim() === REVISION_EVIDENCE_PLACEHOLDER) {
          issue(issues, `$.revisionReceipts[${index}].evidence`, '不得复制输出占位语，必须给出返修后正文中的实际证据')
        }
      })
      expectExactSet(codes, requiredCodes, '$.revisionReceipts[*].code', issues)
      if (codes.length !== new Set(codes).size) {
        issue(issues, '$.revisionReceipts[*].code', '每个返修编码必须且只能回执一次')
      }
    }

    if (issues.length > 0) return failed(issues)
    return passed({
      ...(value as RevisionTextArtifact),
      claims: chapterResult.ok ? chapterResult.value.claims : (value as RevisionTextArtifact).claims
    })
  }
}

export function minimumCompleteChapterCharacters(targetCharacters: number): number {
  return Math.max(900, Math.floor(targetCharacters * 0.4))
}

// 0.52 是全 MiniMax 过渡期按 M2.7 天然长度（一句一段文风下 1200-1500）的实测校准；
// DeepSeek 复岗后按其天然写长可回调。
export function minimumPublishableChapterCharacters(targetCharacters: number): number {
  return Math.max(1_150, Math.floor(targetCharacters * 0.52))
}

export function reviewValidator(
  expectedChapter: number,
  expectedDimension: SpikeReviewDimension
): StructuredValidator<SpikeReviewArtifact> {
  return value => {
    const issues: StructuredValidationIssue[] = []
    const data = expectObject(value, '$', issues)
    if (!data) return failed(issues)
    expectExactNumber(data.chapterIndex, expectedChapter, '$.chapterIndex', issues)
    expectExactString(data.dimension, expectedDimension, '$.dimension', issues)
    if (typeof data.approved !== 'boolean') issue(issues, '$.approved', '必须是布尔值')
    expectNonEmptyString(data.summary, '$.summary', issues)
    expectNonEmptyString(data.globalImpact, '$.globalImpact', issues)
    const findings = validateFindings(data.findings, '$.findings', issues)
    const revisions = expectStringArray(data.requiredRevisions, '$.requiredRevisions', issues, false)
    const blocking = findings.filter(item => item.severity === 'blocker' || item.severity === 'high')
    if (data.approved === true && blocking.length > 0) {
      issue(issues, '$.approved', '存在 blocker/high 时不得批准')
    }
    if (data.approved === true && revisions.length > 0) {
      issue(issues, '$.requiredRevisions', '审查批准时不得保留返修要求')
    }
    if (issues.length > 0) return failed(issues)
    // 确定性归一化：拒绝却无 blocker/high 属"温和拒绝"僵局（中级问题本就不阻断），
    // 按实质通过处理——findings 保留作参考，返修单清空；反向（带高危却批准）仍硬拒。
    if (data.approved === false && blocking.length === 0) {
      return passed({
        ...(value as SpikeReviewArtifact),
        approved: true,
        requiredRevisions: []
      })
    }
    return passed(value as SpikeReviewArtifact)
  }
}

export function preflightReviewValidator(
  expectedChapter: number
): StructuredValidator<SpikeReviewArtifact> {
  const validateReview = reviewValidator(expectedChapter, 'preflight')
  return value => {
    const review = validateReview(value)
    if (!review.ok) return review

    const issues: StructuredValidationIssue[] = []
    const blocking = review.value.findings.filter(item => (
      item.severity === 'blocker' || item.severity === 'high'
    ))
    if (!review.value.approved && blocking.length === 0) {
      issue(issues, '$.findings', '写前拒绝必须至少包含一项 blocker/high')
    }
    blocking.forEach((finding, index) => {
      if (!/^(?:globalPosition|foreshadowActions\[\d+\]):/.test(finding.evidence.trim())) {
        issue(
          issues,
          `$.findings[${index}].evidence`,
          '写前 blocker/high 只能引用可变字段，证据必须以 globalPosition: 或 foreshadowActions[n]: 开头'
        )
      }
    })
    review.value.requiredRevisions.forEach((revision, index) => {
      if (!/(?:globalPosition|foreshadowActions)/.test(revision)) {
        issue(
          issues,
          `$.requiredRevisions[${index}]`,
          '写前修法只能修改 globalPosition 或 foreshadowActions'
        )
      }
    })

    return issues.length > 0 ? failed(issues) : review
  }
}

export function reviewMergeValidator(expectedChapter: number): StructuredValidator<ReviewMergeArtifact> {
  return value => {
    const issues: StructuredValidationIssue[] = []
    const data = expectObject(value, '$', issues)
    if (!data) return failed(issues)
    expectExactNumber(data.chapterIndex, expectedChapter, '$.chapterIndex', issues)
    if (typeof data.approved !== 'boolean') issue(issues, '$.approved', '必须是布尔值')
    expectNonEmptyString(data.summary, '$.summary', issues)
    expectStringArray(data.retainedStrengths, '$.retainedStrengths', issues, true)
    validateReviewRevisions(data.requiredRevisions, data.approved, issues)
    // deliberation 是表达层：存在时须是非空字符串，缺失不阻断（收敛安全）。
    if (data.deliberation !== undefined && (typeof data.deliberation !== 'string' || !data.deliberation.trim())) {
      issue(issues, '$.deliberation', '砚秋思考若给出必须是非空字符串')
    }
    return issues.length > 0 ? failed(issues) : passed(value as ReviewMergeArtifact)
  }
}

export function decisionVerificationValidator(
  expectedChapter: number
): StructuredValidator<DecisionVerificationArtifact> {
  return value => {
    const issues: StructuredValidationIssue[] = []
    const data = expectObject(value, '$', issues)
    if (!data) return failed(issues)
    expectExactNumber(data.chapterIndex, expectedChapter, '$.chapterIndex', issues)
    if (typeof data.approved !== 'boolean') issue(issues, '$.approved', '必须是布尔值')
    expectNonEmptyString(data.summary, '$.summary', issues)
    validateReviewRevisions(data.requiredRevisions, data.approved, issues)
    if (data.approved === true && Array.isArray(data.requiredRevisions) && data.requiredRevisions.length > 0) {
      issue(issues, '$.requiredRevisions', '裁决核验通过时不得保留裁决缺陷')
    }
    return issues.length > 0 ? failed(issues) : passed(value as DecisionVerificationArtifact)
  }
}

export function revisionComplianceValidator(
  expectedChapter: number,
  assignedCodes: string[]
): StructuredValidator<ReviewMergeArtifact> {
  const validateMerge = reviewMergeValidator(expectedChapter)
  return value => {
    const mergeResult = validateMerge(value)
    if (!mergeResult.ok) return mergeResult

    const issues: StructuredValidationIssue[] = []
    const assigned = new Set(assignedCodes)
    if (mergeResult.value.approved && mergeResult.value.requiredRevisions.length > 0) {
      issue(issues, '$.requiredRevisions', '合规核验通过时不得保留返修项')
    }
    mergeResult.value.requiredRevisions.forEach((revision, index) => {
      if (!assigned.has(revision.code)) {
        issue(issues, `$.requiredRevisions[${index}].code`, '只能引用原始砚秋裁决中的返修编码')
      }
    })

    return issues.length > 0 ? failed(issues) : mergeResult
  }
}

export function withLeakMarkerGuard<T>(
  validator: StructuredValidator<T>,
  markers: string[]
): StructuredValidator<T> {
  return value => {
    const serialized = JSON.stringify(value)
    const leaked = markers.filter(marker => marker && serialized.includes(marker))
    if (leaked.length > 0) {
      return failed([{ path: '$', message: `输出包含本章不可公开的标记：${leaked.join('、')}；删除全部相关表述` }])
    }
    return validator(value)
  }
}

// 裁决泄露闸（窄域）：砚秋按设计持有全局真相，deliberation、summary、retainedStrengths
// 是她的思考，可以触及锁定谜底（她会想才能裁）；只有会流进正文或 canon 的字段——
// requiredRevisions 的 instruction（史官逐字执行）与 inventionRulings 的 quote
// （adopt 后登记为本书事实供未来章节引用）——确定性不得含本章不可公开标记。
// 真机教训：全域闸把她在揭晓章的思考每次打回，review-merge 五次全灭整章判死。
export function mergeInstructionLeakGuard(
  validator: StructuredValidator<ReviewMergeArtifact>,
  markers: string[]
): StructuredValidator<ReviewMergeArtifact> {
  return value => {
    const result = validator(value)
    if (!result.ok) return result
    const leaked = new Set<string>()
    const scan = (text: string) => {
      for (const marker of markers) {
        if (marker && text.includes(marker)) leaked.add(marker)
      }
    }
    result.value.requiredRevisions.forEach(item => scan(item.instruction))
    ;(result.value.inventionRulings ?? []).forEach(item => scan(item.quote))
    if (leaked.size > 0) {
      return failed([{
        path: '$.requiredRevisions[*].instruction',
        message: `返修指令或新发明登记文本中出现本章不可公开标记：${[...leaked].join('、')}；deliberation 等思考字段可以触及锁定真相，但写进指令与登记文本不行——改写这些字段，删除上述表述`
      }])
    }
    return result
  }
}

export function groundingAuditValidator(
  expectedChapter: number,
  index: AuthorityIndex,
  chapterText: string,
  forbiddenMarkers: string[]
): StructuredValidator<GroundingAuditArtifact> {
  return withLeakMarkerGuard(value => {
    const issues: StructuredValidationIssue[] = []
    const data = expectObject(value, '$', issues)
    if (!data) return failed(issues)
    expectExactNumber(data.chapterIndex, expectedChapter, '$.chapterIndex', issues)
    expectNonEmptyString(data.summary, '$.summary', issues)
    const normalizedText = normalizeForMatch(chapterText)
    // 单条提取的缺陷只剔除该条（引证走样等价于"没抽到"，属已声明残余风险）；
    // 不设废弃率上限：逐字锚定已保证废弃条目无害，真机证明整件否决换不来提取纪律，
    // 只会把同批的有效提取一起陪葬（chapter-2 末轮 4 次尝试 70-100% 废弃全灭案例）。
    const kept: GroundingExtractedClaim[] = []
    if (!Array.isArray(data.extractedClaims)) {
      issue(issues, '$.extractedClaims', '必须是数组；未发现高风险主张时输出空数组')
    } else {
      for (const claim of data.extractedClaims) {
        if (!claimLocallyValid(claim, normalizedText, index)) continue
        kept.push(claim as GroundingExtractedClaim)
      }
    }
    if (issues.length > 0) return failed(issues)
    return passed({
      chapterIndex: data.chapterIndex as number,
      extractedClaims: kept,
      summary: data.summary as string
    })
  }, forbiddenMarkers)
}

function claimLocallyValid(
  claim: unknown,
  normalizedText: string,
  index: AuthorityIndex
): boolean {
  if (!claim || typeof claim !== 'object' || Array.isArray(claim)) return false
  const item = claim as Record<string, unknown>
  if (typeof item.quote !== 'string' || !normalizeForMatch(item.quote)) return false
  if (!normalizedText.includes(normalizeForMatch(item.quote))) return false
  if (!CLAIM_CATEGORIES.includes(item.category as ClaimCategory)) return false
  if (!['sourced', 'unsourced', 'proposal-as-fact'].includes(String(item.verdict))) return false
  if (!Array.isArray(item.sourceRefs) || item.sourceRefs.some(ref => typeof ref !== 'string')) return false
  const refs = item.sourceRefs as string[]
  if (item.verdict === 'sourced') {
    if (refs.length === 0) return false
    if (refs.some(ref => !index.ids.has(ref))) return false
  } else if (refs.length > 0) {
    return false
  }
  if (typeof item.note !== 'string' || !item.note.trim()) return false
  return true
}

export function mergeWithInventionsValidator(
  expectedChapter: number,
  pendingInventions: PendingInvention[]
): StructuredValidator<ReviewMergeArtifact> {
  const validateMerge = reviewMergeValidator(expectedChapter)
  return value => {
    const merge = validateMerge(value)
    if (!merge.ok) return merge
    const issues: StructuredValidationIssue[] = []
    const rulings = merge.value.inventionRulings ?? []
    if (pendingInventions.length === 0) {
      if (rulings.length > 0) issue(issues, '$.inventionRulings', '本轮没有待裁新发明，不得输出裁决')
      return issues.length > 0 ? failed(issues) : merge
    }
    rulings.forEach((ruling, position) => {
      if (!ruling || typeof ruling !== 'object') {
        issue(issues, `$.inventionRulings[${position}]`, '必须是对象')
        return
      }
      if (!['adopt', 'remove'].includes(ruling.ruling)) {
        issue(issues, `$.inventionRulings[${position}].ruling`, '只能是 adopt 或 remove')
      }
      if (typeof ruling.reason !== 'string' || !ruling.reason.trim()) {
        issue(issues, `$.inventionRulings[${position}].reason`, '必须说明裁决理由')
      }
    })
    const matched = new Set<number>()
    for (const invention of pendingInventions) {
      const hit = rulings.findIndex((ruling, position) => !matched.has(position)
        && typeof ruling?.quote === 'string'
        && normalizedOverlap(ruling.quote, invention.quote))
      if (hit === -1) {
        issue(issues, '$.inventionRulings', `缺少对该新发明的裁决：${invention.quote}；不得用"交写作方申报/交砚秋裁决"踢回，必须在 inventionRulings 中逐条给出 adopt 或 remove`)
      } else {
        matched.add(hit)
      }
    }
    if (matched.size !== rulings.length) {
      issue(issues, '$.inventionRulings', '裁决必须与待裁清单一一对应，不得多裁或重复')
    }
    return issues.length > 0 ? failed(issues) : merge
  }
}

function normalizedOverlap(a: string, b: string): boolean {
  const left = normalizeForMatch(a)
  const right = normalizeForMatch(b)
  if (!left || !right) return false
  return left.includes(right) || right.includes(left)
}

function validateFindings(
  value: unknown,
  path: string,
  issues: StructuredValidationIssue[]
): SpikeFinding[] {
  if (!Array.isArray(value)) {
    issue(issues, path, '必须是数组')
    return []
  }
  value.forEach((finding, index) => {
    const item = expectObject(finding, `${path}[${index}]`, issues)
    if (!item) return
    if (!['blocker', 'high', 'medium', 'low', 'info'].includes(String(item.severity))) {
      issue(issues, `${path}[${index}].severity`, '严重度非法')
    }
    for (const field of ['code', 'evidence', 'message', 'fix'] as const) {
      expectNonEmptyString(item[field], `${path}[${index}].${field}`, issues)
    }
    rejectPlaceholderCode(item.code, `${path}[${index}].code`, issues)
  })
  return value as SpikeFinding[]
}

function validateReviewRevisions(
  value: unknown,
  approved: unknown,
  issues: StructuredValidationIssue[]
): void {
  if (!Array.isArray(value)) {
    issue(issues, '$.requiredRevisions', '必须是数组')
    return
  }
  const codes: string[] = []
  value.forEach((revision, index) => {
    const item = expectObject(revision, `$.requiredRevisions[${index}]`, issues)
    if (!item) return
    for (const field of ['code', 'target', 'evidence', 'instruction'] as const) {
      expectNonEmptyString(item[field], `$.requiredRevisions[${index}].${field}`, issues)
    }
    rejectPlaceholderCode(item.code, `$.requiredRevisions[${index}].code`, issues)
    if (typeof item.code === 'string') codes.push(item.code)
  })
  if (codes.length !== new Set(codes).size) {
    issue(issues, '$.requiredRevisions[*].code', '返修编码不得重复')
  }
  if (approved === false && value.length === 0) {
    issue(issues, '$.requiredRevisions', '不通过时必须至少有一项返修')
  }
}

function rejectPlaceholderCode(value: unknown, path: string, issues: StructuredValidationIssue[]): void {
  if (value === 'stable-code' || value === 'EXAMPLE_ISSUE_DO_NOT_COPY') {
    issue(issues, path, '必须按实际问题生成稳定编码，不得复制输出示例')
  }
}

function expectObject(
  value: unknown,
  path: string,
  issues: StructuredValidationIssue[]
): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    issue(issues, path, '必须是对象')
    return null
  }
  return value as Record<string, unknown>
}

function expectObjectWithoutIssue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function expectExactSet(
  value: unknown[],
  expected: string[],
  path: string,
  issues: StructuredValidationIssue[]
): void {
  const actual = value.filter((item): item is string => typeof item === 'string')
  const normalizedActual = [...new Set(actual)].sort()
  const normalizedExpected = [...new Set(expected)].sort()
  if (JSON.stringify(normalizedActual) !== JSON.stringify(normalizedExpected)) {
    issue(issues, path, `必须严格覆盖：${normalizedExpected.join(', ')}`)
  }
}

function expectNonEmptyString(value: unknown, path: string, issues: StructuredValidationIssue[]): void {
  if (typeof value !== 'string' || !value.trim()) issue(issues, path, '必须是非空字符串')
}

function expectExactString(
  value: unknown,
  expected: string,
  path: string,
  issues: StructuredValidationIssue[]
): void {
  if (value !== expected) issue(issues, path, `必须严格等于 ${expected}`)
}

function expectExactNumber(
  value: unknown,
  expected: number,
  path: string,
  issues: StructuredValidationIssue[]
): void {
  if (value !== expected) issue(issues, path, `必须严格等于 ${expected}`)
}

function expectStringArray(
  value: unknown,
  path: string,
  issues: StructuredValidationIssue[],
  nonEmpty: boolean
): string[] {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string' || !item.trim())) {
    issue(issues, path, '必须是非空字符串数组')
    return []
  }
  if (nonEmpty && value.length === 0) issue(issues, path, '不得为空数组')
  return value as string[]
}

function issue(issues: StructuredValidationIssue[], path: string, message: string): void {
  issues.push({ path, message })
}

function passed<T>(value: T): StructuredValidation<T> {
  return { ok: true, value }
}

function failed<T>(issues: StructuredValidationIssue[]): StructuredValidation<T> {
  return { ok: false, issues }
}
