export interface ProseRhythmReport {
  paragraphCount: number
  narrativeParagraphCount: number
  shortNarrativeCount: number
  shortNarrativeRatio: number
  maxConsecutiveShortNarrative: number
  fragmented: boolean
  penalty: number
  sample: string[]
}

const DIALOGUE_OPENERS = new Set(['“', '「', '『', '"'])
const MAX_SHORT_NARRATIVE_LENGTH = 12

function isSeparator(text: string): boolean {
  return /^(?:[-—*_=·…]\s*){3,}$/.test(text)
}

/**
 * 检测“一句一段”被机械化成碎句瀑布的情况。
 * 对白不计入短叙述比例，也会打断连排；正常紧张场景可以短，连续整章短才判违规。
 */
export function analyzeProseRhythm(content: string): ProseRhythmReport {
  const paragraphs = (content || '').split(/\n+/).map(text => text.trim()).filter(Boolean).filter(text => !isSeparator(text))
  let narrativeParagraphCount = 0
  let shortNarrativeCount = 0
  let run = 0
  let maxRun = 0
  let currentRun: string[] = []
  let sample: string[] = []

  for (const paragraph of paragraphs) {
    const compact = paragraph.replace(/\s+/g, '')
    const isDialogue = DIALOGUE_OPENERS.has(compact[0] || '')
    if (isDialogue) {
      run = 0
      currentRun = []
      continue
    }
    narrativeParagraphCount++
    if (compact.length <= MAX_SHORT_NARRATIVE_LENGTH) {
      shortNarrativeCount++
      run++
      currentRun.push(compact)
      if (run > maxRun) {
        maxRun = run
        sample = currentRun.slice(-5)
      }
    } else {
      run = 0
      currentRun = []
    }
  }

  const ratio = narrativeParagraphCount ? shortNarrativeCount / narrativeParagraphCount : 0
  const fragmented = narrativeParagraphCount >= 20 && (ratio > 0.62 || maxRun >= 8)
  return {
    paragraphCount: paragraphs.length,
    narrativeParagraphCount,
    shortNarrativeCount,
    shortNarrativeRatio: Math.round(ratio * 1000) / 1000,
    maxConsecutiveShortNarrative: maxRun,
    fragmented,
    penalty: Math.round((ratio * 100 + maxRun * 2) * 10) / 10,
    sample
  }
}
