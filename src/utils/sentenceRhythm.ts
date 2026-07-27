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

/**
 * 是否值得为句长节奏返工一次。
 *
 * v49 实测：prompt 层改动（清毒行 + 加语料范本）完全无效，句长中位反而 14→10——
 * 印证项目早有的教训「prompt 层约束对字数无效」。所以改成程序闸触发定向返工。
 *
 * v50 实测：返工**确实有效**——长句比 5.3%→10.9%（翻倍）、短句比 61.2%→52.3%（首次进容差）、
 * 文风指纹分 61.4→78.3（历史最高）。但它**卡在了阈值死区**：
 * 返工线原本设成 long<10% 且 short>58%（比红标线 15%/55% 更严），
 * 结果稿子改到 10.9%/52.3% 就不再触发，而红标仍在报——测得出、不再改。
 *
 * 现在把返工线与红标线**对齐**：红标报什么，就返工什么。理由是 v50 已经证明
 * 返工的边际收益是正的（且有 pickCleanerDraft 兜底，改不好就沿用原稿），
 * 没有理由留一条"知道不合格但不动手"的死区。
 */
export function needsRhythmRework(text: string): boolean {
  const r = analyzeSentenceRhythm(text)
  if (r.sentenceCount < MIN_SENTENCES) return false
  return r.longRatio < CORPUS_LONG_RATIO_MIN || r.shortRatio > CORPUS_SHORT_RATIO_MAX
}

/** 返工指令：把本章实测数字交给模型，并讲清怎么改——不是只说"不合格"。 */
export function buildRhythmDirective(r: SentenceRhythmReport): string {
  const nl = String.fromCharCode(10)
  return [
    '【句长节奏返工·必须改】上一稿的句长分布塌了：',
    `- 长句（>${LONG_MIN}字逗号链复句）仅占 ${(r.longRatio * 100).toFixed(1)}%，主人语料是 22%`,
    `- 短句（≤${SHORT_MAX}字）占 ${(r.shortRatio * 100).toFixed(1)}%，主人语料是 38%`,
    `- 句长中位 ${r.median} 字，主人语料是 22-23 字`,
    '怎么改：把相邻的两三个短句合成一个逗号链复句——一个动作带出环境、环境带出判断，',
    '用「也/而/就/还/便/但」这类白话虚词串起来，不要用「然而/因此/由于」这类书面语关联词。',
    '目标：约两成句子超 40 字，约四成仍是短句（长短兼备，不是全长也不是全短）。',
    '对白照旧简短，只改叙述句。剧情事件、信息边界、章尾钩子一律不动。'
  ].join(nl)
}

/** 语料基准：中位 22-23 取中值，长句 22%，短句 38% */
const TARGET_MEDIAN = 22.5
const TARGET_LONG = 0.22
const TARGET_SHORT = 0.38

/**
 * 句长节奏综合分（越小越好），用于"返工稿到底有没有更好"的采纳判定。
 *
 * v51 实测的真 bug：返工把长句比 7.1%→11.6%，**中位却 14→11**，而采纳只看长句比，
 * 于是照收——稿子被改得更两极（更多超长 + 更多碎句），不是整体右移。
 * 中位是真正的目标指标，必须进打分，而且权重最高。
 */
export function rhythmScore(r: Pick<SentenceRhythmReport, 'median' | 'longRatio' | 'shortRatio'>): number {
  const medianGap = Math.abs(r.median - TARGET_MEDIAN)            // 每差 1 字记 1 分
  const longGap = Math.max(0, TARGET_LONG - r.longRatio) * 100    // 每差 1 个百分点记 1 分
  const shortGap = Math.max(0, r.shortRatio - TARGET_SHORT) * 100
  // 中位权重最高：它是目标本身，长短占比只是达成它的手段
  return medianGap * 2 + longGap + shortGap * 0.5
}
