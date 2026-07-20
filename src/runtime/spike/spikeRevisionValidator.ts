import type {
  StructuredValidationIssue,
  StructuredValidator
} from '@/utils/structuredResultAdapter'
import type { AuthorityIndex } from './spikeClaimLedger'
import { inspectSpikeChapter } from './spikeMechanicalReview'
import type { SpikeMechanicalArtifact, SpikePriorChapter } from './spikePrompts'
import { requireChapter } from './spikeSample'
import {
  chapterTextValidator,
  minimumCompleteChapterCharacters,
  minimumPublishableChapterCharacters,
  revisionTextValidator,
  type ChapterTextArtifact,
  type ReviewMergeArtifact,
  type RevisionTextArtifact
} from './spikeStageSchemas'

export function createSpikeEditedChapterValidator(
  chapterIndex: number,
  prior: SpikePriorChapter[],
  authority?: AuthorityIndex,
  approvedInventionQuotes: string[] = [],
  draftCharacters?: number
): StructuredValidator<ChapterTextArtifact> {
  const chapter = requireChapter(chapterIndex)
  // 校书是修文不是缩写：初稿已过线时，允许下探到初稿的 88%，但不得低于完整度底线。
  const publishableFloor = minimumPublishableChapterCharacters(chapter.targetCharacters)
  const editFloor = draftCharacters === undefined
    ? publishableFloor
    : Math.max(
      minimumCompleteChapterCharacters(chapter.targetCharacters),
      Math.min(publishableFloor, Math.floor(draftCharacters * 0.88))
    )
  const baseValidator = chapterTextValidator(
    chapter.index,
    chapter.title,
    editFloor,
    authority
  )

  return value => {
    const base = baseValidator(value)
    const issues = base.ok ? [] : [...base.issues]
    const text = base.ok ? base.value : chapterTextCandidate(value)
    // 校书是整章重写：文风类高危（对比句式、精确值等）每次重写都会随机换位出现，
    // 整件否决不收敛；改由首轮汇合强制并入裁决、定向返修点杀。这里只硬拒造假/泄露类。
    if (text) {
      issues.push(...blockingMechanicalIssues(chapterIndex, text, prior, approvedInventionQuotes)
        .filter(item => FABRICATION_CODES.some(code => item.message.startsWith(code))))
    }
    return issues.length > 0 ? { ok: false, issues } : base
  }
}

// 造假/泄露类：写作类校验器整件否决单次尝试（防止提交），终末也硬拦。
export const FABRICATION_CODES = [
  'EMPTY_CHAPTER', 'CHAPTER_IDENTITY', 'KNOWLEDGE_LEAK', 'LOCKED_FACT_CONTRADICTION',
  'UNSOURCED_FOREIGN_TOKEN', 'EXEMPLAR_NAME_LEAK', 'DUPLICATE_TITLE'
]

export function isFabricationFinding(code: string): boolean {
  return FABRICATION_CODES.includes(code)
}

// 用户明令必须消除、绝不放行的句式（如"不是……而是……"AI 句）。
// 与造假类不同：这些**不**在写作类校验器整件否决单次尝试（否则整章重写随机换位不收敛），
// 而是靠多轮定向返修磨掉，并在终末 quality-gate 硬拦——磨不掉宁可章节失败也不放行。
export const MUST_ELIMINATE_CODES = ['AI_CONTRAST_FRAME']

export function isTerminalHardGate(code: string): boolean {
  return FABRICATION_CODES.includes(code) || MUST_ELIMINATE_CODES.includes(code)
}

// 终末硬闸命中项：severity 达 blocker/high 且 code 属造假类或 MUST_ELIMINATE 类。
// terminal-mechanical 检出后由 terminal-style-repair 给一次定向清污机会，
// quality-gate 对清污后最终正文再跑一次本过滤，仍命中才判死整章。
export function terminalHardGateFindings(
  mechanical: SpikeMechanicalArtifact
): SpikeMechanicalArtifact['findings'] {
  return mechanical.findings.filter(item => (
    (item.severity === 'blocker' || item.severity === 'high') && isTerminalHardGate(item.code)
  ))
}

export function createSpikeRevisionValidator(
  chapterIndex: number,
  decision: ReviewMergeArtifact,
  prior: SpikePriorChapter[],
  authority?: AuthorityIndex,
  removedQuotes: string[] = [],
  approvedInventionQuotes: string[] = []
): StructuredValidator<RevisionTextArtifact> {
  const chapter = requireChapter(chapterIndex)
  const baseValidator = revisionTextValidator(
    chapter.index,
    chapter.title,
    minimumCompleteChapterCharacters(chapter.targetCharacters),
    decision.requiredRevisions.map(item => item.code),
    authority,
    removedQuotes
  )
  const enforceLengthBudget = decision.requiredRevisions.some(item => (
    item.code === 'TOO_LONG' || item.code.includes('LENGTH_OVER_BUDGET')
  ))
  const maximumCharacters = Math.ceil(chapter.targetCharacters * 1.4)

  return value => {
    const base = baseValidator(value)
    const issues = base.ok ? [] : [...base.issues]
    const text = base.ok ? base.value : chapterTextCandidate(value)
    const mechanical = text
      ? inspectSpikeChapter({ chapterIndex, text, prior, approvedInventionQuotes })
      : undefined
    // 与 edit 统一：整章重写时文风类高危随机换位、整件否决不收敛；只硬拒造假/泄露类，
    // 文风瑕疵交下游机械闸记录、汇合并入裁决、下一轮定向返修。
    if (text) {
      issues.push(...blockingMechanicalIssues(chapterIndex, text, prior, approvedInventionQuotes)
        .filter(item => FABRICATION_CODES.some(code => item.message.startsWith(code))))
    }
    if (enforceLengthBudget && mechanical && mechanical.stats.characters > maximumCharacters) {
      issues.push({
        path: '$.chapter',
        message: `TOO_LONG: 正文 ${mechanical.stats.characters} 字符，砚秋已要求压缩，必须不超过 ${maximumCharacters} 字符`
      })
    }

    return issues.length > 0 ? { ok: false, issues } : base
  }
}

function chapterTextCandidate(value: unknown): ChapterTextArtifact | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const data = value as Record<string, unknown>
  if (
    typeof data.chapterIndex !== 'number'
    || typeof data.title !== 'string'
    || typeof data.chapter !== 'string'
    || typeof data.summary !== 'string'
    || !Array.isArray(data.changes)
  ) return null
  return value as ChapterTextArtifact
}

function blockingMechanicalIssues(
  chapterIndex: number,
  text: ChapterTextArtifact,
  prior: SpikePriorChapter[],
  approvedInventionQuotes: string[]
): StructuredValidationIssue[] {
  return inspectSpikeChapter({ chapterIndex, text, prior, approvedInventionQuotes }).findings
    .filter(item => item.severity === 'blocker' || item.severity === 'high')
    .map(item => ({
      path: '$.chapter',
      message: `${item.code}: ${item.message}；证据：${item.evidence}；修法：${item.fix}`
    }))
}
