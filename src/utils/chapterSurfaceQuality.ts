import { findContrastFrames } from './aiTell'
import { analyzeProseRhythm, type ProseRhythmReport } from './proseRhythm'

export interface ChapterSurfaceQualityReport {
  wordCount: number
  wordDistance: number
  wordsInRange: boolean
  rhythm: ProseRhythmReport
  contrastFrames: string[]
  failureCount: number
  score: number
}

/** 中文网文的“字数”不应把换行、缩进等排版空白算进去。 */
export function countProseCharacters(content: string): number {
  return Array.from(String(content || '').replace(/\s+/g, '')).length
}

/** 检出章首对上章结尾的逐字复述；只找长度 12-40 的片段，避免短语误报。 */
export function findOpeningDuplicate(previousContent: string, currentContent: string): string {
  const previousTail = String(previousContent || '').replace(/\s+/g, '').slice(-80)
  if (previousTail.length < 12) return ''
  const currentHead = String(currentContent || '').slice(0, 100).replace(/\s+/g, '')
  for (let length = Math.min(40, previousTail.length); length >= 12; length--) {
    for (let index = 0; index + length <= previousTail.length; index++) {
      const fragment = previousTail.slice(index, index + length)
      if (currentHead.includes(fragment)) return fragment
    }
  }
  return ''
}

/**
 * 终末表层质量口径。min/max 已经是目标字数的容差区间，不能再次放宽。
 * score 只用于多稿择优；是否可提交以 failureCount === 0 为准。
 */
export function assessChapterSurfaceQuality(
  content: string,
  minWords: number,
  maxWords: number
): ChapterSurfaceQualityReport {
  const wordCount = countProseCharacters(content)
  const wordDistance = wordCount < minWords
    ? minWords - wordCount
    : wordCount > maxWords
      ? wordCount - maxWords
      : 0
  const rhythm = analyzeProseRhythm(content)
  const contrastFrames = findContrastFrames(content)
  // 字数缓冲带：LLM 数不了字，小幅越界（真机：超上限 74 字返工 9 次回不来）判警告不判死。
  // 缓冲 = max(60, 区间宽度的 15%)——超出缓冲才算字数失败。
  const wordSlack = Math.max(60, Math.round((maxWords - minWords) * 0.15))
  const wordFailed = wordDistance > wordSlack
  const failureCount = Number(wordFailed) + Number(rhythm.fragmented) + Number(contrastFrames.length > 0)
  return {
    wordCount,
    wordDistance,
    wordsInRange: wordDistance === 0,
    rhythm,
    contrastFrames,
    failureCount,
    score: failureCount * 1_000_000 + contrastFrames.length * 10_000 + wordDistance * 10 + rhythm.penalty
  }
}
