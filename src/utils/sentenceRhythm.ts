// 句长分布闸（A1-5 文风模式层）。
//
// v46 文风指纹：句长中位 15 vs 语料目标 22-23。实测主人两本共 5 万句语料后的关键认知：
// **句长是双峰分布**——中位 22-23｜≤15 字占 38%｜>40 字占 22-25%｜P75=38-41｜P90=53-56。
// 模型只产出了短句那一半（v46 长句比仅 7.75%）。所以问题不是"要写长"，
// 而是**缺了长复句这一半**——长句正是叙述密度与信息量的载体，缺了它中位数自然塌到 15。
//
// 项目自己的教训：prompt 规则没牙齿就学 canonGuard 程序化。这里给缺口一个确定性红标。

export interface SentenceRhythmReport {
  sentenceCount: number
  median: number
  /** ≤15 字的短句占比 */
  shortRatio: number
  /** >40 字的长复句占比 */
  longRatio: number
}

const SHORT_MAX = 15
const LONG_MIN = 40
/** 少于这么多句就不判——样本不足下结论是误伤 */
const MIN_SENTENCES = 12

/** 长句占比红线：语料实测 22-25%，放宽到 15% 只抓明显缺失 */
export const CORPUS_LONG_RATIO_MIN = 0.15
/** 短句占比红线：语料实测 38%，放宽到 55% 只抓"通篇碎句" */
export const CORPUS_SHORT_RATIO_MAX = 0.55
/** 短句下限：通篇长句同样失衡（语料 38%，放宽到 18%） */
const CORPUS_SHORT_RATIO_MIN = 0.18

function splitSentences(text: string): string[] {
  return String(text || '')
    .split(/[。！？!?\n]+/)
    .map(s => s.trim())
    .filter(Boolean)
}

export function analyzeSentenceRhythm(text: string): SentenceRhythmReport {
  const lengths = splitSentences(text).map(s => s.length).sort((a, b) => a - b)
  const n = lengths.length
  if (!n) return { sentenceCount: 0, median: 0, shortRatio: 0, longRatio: 0 }
  return {
    sentenceCount: n,
    median: lengths[Math.floor(n / 2)],
    shortRatio: lengths.filter(l => l <= SHORT_MAX).length / n,
    longRatio: lengths.filter(l => l > LONG_MIN).length / n
  }
}

/** 只红标不杀书。抓两个方向的失衡：长句缺失（v46 形态）与通篇碎句。 */
export function checkSentenceRhythm(text: string): string[] {
  const r = analyzeSentenceRhythm(text)
  if (r.sentenceCount < MIN_SENTENCES) return []
  const warnings: string[] = []
  if (r.longRatio < CORPUS_LONG_RATIO_MIN) {
    warnings.push(`长句（>${LONG_MIN}字复句）仅占 ${(r.longRatio * 100).toFixed(1)}%，语料基准约 22%——叙述密度不足，句长中位会塌到 ${r.median}`)
  }
  if (r.shortRatio > CORPUS_SHORT_RATIO_MAX) {
    warnings.push(`短句（≤${SHORT_MAX}字）占 ${(r.shortRatio * 100).toFixed(1)}%，语料基准约 38%——通篇碎句，节奏发飘`)
  } else if (r.shortRatio < CORPUS_SHORT_RATIO_MIN) {
    warnings.push(`短句（≤${SHORT_MAX}字）仅占 ${(r.shortRatio * 100).toFixed(1)}%，语料基准约 38%——通篇长句，读起来累`)
  }
  return warnings
}
