import type { StructuredValidationIssue } from '@/utils/structuredResultAdapter'
import type { SpikePriorChapter } from './spikePrompts'
import { SPIKE_SAMPLE_BOOK, buildRoleKnowledgePacket, requireChapter } from './spikeSample'
import type { ReviewMergeArtifact, SpikeFinding, SpikeReviewArtifact } from './spikeStageSchemas'

export const CLAIM_CATEGORIES = [
  'past-event', 'habit-relation', 'object-origin', 'identity', 'precision', 'causal-conclusion'
] as const
export type ClaimCategory = typeof CLAIM_CATEGORIES[number]

export interface ChapterClaim {
  quote: string
  category: ClaimCategory
  sourceRefs: string[]
  newInvention?: boolean
}

export interface AuthoritySource { id: string; text: string }

export interface AuthorityIndex {
  chapterIndex: number
  sources: AuthoritySource[]
  ids: Set<string>
  normalizedCorpus: string
}

export interface ApprovedInvention {
  id: string
  chapterIndex: number
  quote: string
  reason: string
}

export interface GroundingExtractedClaim {
  quote: string
  category: ClaimCategory
  verdict: 'sourced' | 'unsourced' | 'proposal-as-fact'
  sourceRefs: string[]
  note: string
}

export interface PendingInvention {
  quote: string
  category: ClaimCategory
  note: string
}

export interface ClaimReconciliation {
  review: SpikeReviewArtifact
  pendingInventions: PendingInvention[]
}

export function normalizeQuote(text: string): string {
  return text.replace(/\s/g, '')
}

/** 引证匹配归一化：剥离空白与标点。改写是换词不是换标点，故不放宽反伪造语义。 */
export function normalizeForMatch(text: string): string {
  return text.replace(/[\s，。！？、“”‘’：；…—－·【】《》〈〉（）()\[\],.!?;:'"\-～~]/g, '')
}

export function buildChapterAuthorityIndex(
  chapterIndex: number,
  prior: SpikePriorChapter[],
  approvedInventions: ApprovedInvention[]
): AuthorityIndex {
  const chapter = requireChapter(chapterIndex)
  const sources: AuthoritySource[] = [
    { id: 'premise', text: SPIKE_SAMPLE_BOOK.premise },
    { id: 'narrative', text: SPIKE_SAMPLE_BOOK.narrative }
  ]
  for (const fact of SPIKE_SAMPLE_BOOK.facts) {
    if (fact.earliestReaderChapter === null || fact.earliestReaderChapter > chapterIndex) continue
    sources.push({ id: `fact:${fact.id}`, text: fact.text })
    SPIKE_SAMPLE_BOOK.factInterpretations
      .filter(item => item.factId === fact.id)
      .forEach((item, index) => sources.push({ id: `interpretation:${fact.id}:${index + 1}`, text: item.text }))
  }
  sources.push(
    { id: 'contract:objective', text: chapter.objective },
    { id: 'contract:openingState', text: chapter.openingState },
    { id: 'contract:endingState', text: chapter.endingState },
    { id: 'contract:hook', text: chapter.hook }
  )
  chapter.mustHappen.forEach((text, index) => sources.push({ id: `contract:mustHappen[${index}]`, text }))
  for (const [roleId, cues] of Object.entries(chapter.rolePrivateCues)) {
    cues.forEach((text, index) => sources.push({ id: `cue:${roleId}:${index + 1}`, text }))
  }
  const seenIds = new Set(sources.map(item => item.id))
  for (const roleId of chapter.participantIds) {
    const packet = buildRoleKnowledgePacket(roleId, chapterIndex)
    for (const item of packet.knowledgeItems) {
      sources.push({ id: `role:${roleId}:${item.ref}`, text: item.text })
      if (!seenIds.has(item.ref)) {
        seenIds.add(item.ref)
        sources.push({ id: item.ref, text: item.text })
      }
    }
  }
  for (const item of prior.filter(entry => entry.index < chapterIndex)) {
    sources.push(
      { id: `prior:${item.index}:summary`, text: item.summary },
      { id: `prior:${item.index}:ending`, text: item.endingState },
      { id: `prior:${item.index}:tail`, text: item.tail }
    )
  }
  for (const invention of approvedInventions.filter(item => item.chapterIndex < chapterIndex)) {
    sources.push({ id: invention.id, text: invention.quote })
  }
  return {
    chapterIndex,
    sources,
    ids: new Set(sources.map(item => item.id)),
    normalizedCorpus: normalizeQuote(sources.map(item => item.text).join('\n'))
  }
}

export function validateChapterClaims(
  claims: unknown,
  chapterText: string,
  index: AuthorityIndex
): StructuredValidationIssue[] {
  const issues: StructuredValidationIssue[] = []
  if (!Array.isArray(claims)) {
    return [{ path: '$.claims', message: '必须是数组；无申报时输出空数组' }]
  }
  const normalizedText = normalizeForMatch(chapterText)
  claims.forEach((claim, position) => {
    const path = `$.claims[${position}]`
    if (!claim || typeof claim !== 'object' || Array.isArray(claim)) {
      issues.push({ path, message: '必须是对象' })
      return
    }
    const item = claim as Record<string, unknown>
    if (typeof item.quote !== 'string' || !normalizeForMatch(item.quote)) {
      issues.push({ path: `${path}.quote`, message: '必须是非空字符串' })
    } else if (!normalizedText.includes(normalizeForMatch(item.quote))) {
      issues.push({ path: `${path}.quote`, message: '引证必须逐字出现在正文中，不得改写或概述' })
    }
    if (!CLAIM_CATEGORIES.includes(item.category as ClaimCategory)) {
      issues.push({ path: `${path}.category`, message: `类别必须是：${CLAIM_CATEGORIES.join('、')}` })
    }
    if (!Array.isArray(item.sourceRefs) || item.sourceRefs.some(ref => typeof ref !== 'string')) {
      issues.push({ path: `${path}.sourceRefs`, message: '必须是字符串数组' })
      return
    }
    const refs = item.sourceRefs as string[]
    const invalid = refs.filter(ref => !index.ids.has(ref))
    if (invalid.length > 0) {
      issues.push({ path: `${path}.sourceRefs`, message: `引用了权威索引中不存在的来源：${invalid.join('、')}` })
    }
    if (item.newInvention !== true && refs.length === 0) {
      issues.push({ path: `${path}.sourceRefs`, message: '非新发明申报必须至少给出一个权威来源 id' })
    }
  })
  return issues
}

export function reconcileChapterClaims(input: {
  chapterIndex: number
  writerClaims: ChapterClaim[]
  extracted: GroundingExtractedClaim[]
  index: AuthorityIndex
  /** 上一轮已通过对账的文本；其中已存在的主张不再回溯追责，只追新增内容。 */
  previousText?: string
}): ClaimReconciliation {
  const findings: SpikeFinding[] = []
  const pendingInventions: PendingInvention[] = []
  // 带有效来源的申报按 sourced 处理（更严格的解释）；来源为空才是真正待裁的新发明。
  const declaredInventions = input.writerClaims
    .filter(claim => claim.newInvention === true && claim.sourceRefs.length === 0)
  const matchesInvention = (quote: string) => declaredInventions
    .some(claim => quotesOverlap(claim.quote, quote))
  const normalizedPrevious = input.previousText === undefined
    ? null
    : normalizeForMatch(input.previousText)

  for (const claim of input.extracted) {
    if (claim.verdict === 'sourced') {
      const invalid = claim.sourceRefs.filter(ref => !input.index.ids.has(ref))
      if (invalid.length === 0 && claim.sourceRefs.length > 0) continue
      findings.push({
        severity: 'high',
        code: 'UNVERIFIED_SOURCE_REF',
        evidence: claim.quote,
        message: `凭证官声称有来源，但引用无效：${invalid.join('、') || '（未给出来源）'}`,
        fix: '删除该主张或改为当场可观察事实'
      })
      continue
    }
    if (matchesInvention(claim.quote)) continue
    if (normalizedPrevious !== null && adjudicatedCoverage(claim.quote, normalizedPrevious) >= 0.8) {
      findings.push({
        severity: 'info',
        code: 'PRIOR_ROUND_CLAIM',
        evidence: claim.quote,
        message: '该表述由上一轮已裁决的文本与裁决修复句构成，本轮不回溯追责，仅记录供诊断',
        fix: '无需处理'
      })
      continue
    }
    findings.push({
      severity: 'high',
      code: 'UNDECLARED_UNSOURCED_CLAIM',
      evidence: claim.quote,
      message: `正文包含未申报且无权威来源的具体主张（${claim.note}）`,
      fix: '删除该主张、改为当场可观察事实，或由写作方显式申报为新发明交砚秋裁决'
    })
  }
  for (const claim of declaredInventions) {
    pendingInventions.push({ quote: claim.quote, category: claim.category, note: '写作方申报的新发明' })
  }

  const blocking = findings.filter(item => item.severity === 'blocker' || item.severity === 'high')
  const approved = blocking.length === 0
  return {
    review: {
      chapterIndex: input.chapterIndex,
      dimension: 'grounding',
      approved,
      summary: approved
        ? (pendingInventions.length > 0
          ? `凭证对账通过：无来源主张已清零；有 ${pendingInventions.length} 处新发明等待砚秋裁决。`
          : '凭证对账通过：正文具体主张均有权威来源。')
        : `凭证对账发现 ${blocking.length} 处无来源主张，必须删除、改写或显式申报为新发明。`,
      findings,
      requiredRevisions: blocking.map(item => `${item.fix}：${item.evidence}`),
      globalImpact: '无（本工件由程序对账生成，不含全局视角判断）'
    },
    pendingInventions
  }
}

// 终末对账清污后重对账用的提取清单过滤：既有提取中只有引证仍逐字留在当前正文的
// 条目才继续追责；已被清污删除或改写的句子不再追（改写出的新句若为无来源主张，
// 由写作方 claims 申报义务与后续门禁把关，不为省一次提取而全量重提）。
export function claimsStillPresent(
  extracted: GroundingExtractedClaim[],
  chapterText: string
): GroundingExtractedClaim[] {
  const normalizedText = normalizeForMatch(chapterText)
  return extracted.filter(claim => {
    const quote = normalizeForMatch(claim.quote)
    return quote.length > 0 && normalizedText.includes(quote)
  })
}

export function withInventionRemovals(
  decision: ReviewMergeArtifact,
  pendingInventions: PendingInvention[]
): { decision: ReviewMergeArtifact; removedQuotes: string[] } {
  const rulings = decision.inventionRulings ?? []
  const removedQuotes: string[] = []
  const additions: ReviewMergeArtifact['requiredRevisions'] = []
  pendingInventions.forEach((invention, position) => {
    const ruling = rulings.find(item => quotesOverlap(item.quote, invention.quote))
    if (!ruling || ruling.ruling !== 'remove') return
    removedQuotes.push(invention.quote)
    additions.push({
      code: `REMOVE_INVENTION_${position + 1}`,
      target: '完整正文',
      evidence: invention.quote,
      instruction: `删除这处未获采纳的新发明，或改为不承担线索、身份、因果与人物历史功能的当场描写：${invention.quote}`
    })
  })
  if (additions.length === 0) return { decision, removedQuotes }
  return {
    decision: {
      ...decision,
      approved: false,
      summary: `${decision.summary}；另有 ${additions.length} 处新发明被裁定移除，必须返修。`,
      requiredRevisions: [...decision.requiredRevisions, ...additions]
    },
    removedQuotes
  }
}

function quotesOverlap(a: string, b: string): boolean {
  const left = normalizeForMatch(a)
  const right = normalizeForMatch(b)
  if (!left || !right) return false
  return left.includes(right) || right.includes(left)
}

/**
 * 已裁决语料对引证的分片覆盖率：整句连续命中记 1；否则按 6 字滑窗统计命中占比。
 * 裁决修复句与旧句拼接的引证只在接缝处缺少数片（覆盖率高），真正的新造句大部分
 * 词组为新（覆盖率低）——以 0.8 为界确定性区分，不做语义判断。
 */
function adjudicatedCoverage(quote: string, normalizedCorpus: string): number {
  const normalized = normalizeForMatch(quote)
  if (!normalized) return 0
  if (normalizedCorpus.includes(normalized)) return 1
  const size = 5
  if (normalized.length <= size) return normalizedCorpus.includes(normalized) ? 1 : 0
  let hits = 0
  let total = 0
  for (let start = 0; start + size <= normalized.length; start += 1) {
    total += 1
    if (normalizedCorpus.includes(normalized.slice(start, start + size))) hits += 1
  }
  return total === 0 ? 0 : hits / total
}
