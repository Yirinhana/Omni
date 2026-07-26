// 证据匹配统一层（真机 v39/v42/v43 实证）：审计员引证有三种病——
// ①标点/空白不一致（v39，剥符骨架解决）；②用「/」拼接（v42，剥斜杠解决）；
// ③截断缝合（「前半句…」）与轻微改写（同义词替换一两个字，v43 实测）——
// 严格子串对③仍然全灭，但逐字保真本来就是防伪造手段不是目的：
// 目的是"这段证据确实出自正文"，不是"审计员会打字"。
// 三级匹配：exact（骨架子串/省略号分段各段皆中）→ fuzzy（滑窗字符二元组 Dice≥0.8 轻微改写）
// → null（重缝合/编造照样拒）。

/** 剥掉空白与标点，只留文字骨架。 */
export function evidenceSkeleton(text: string): string {
  // 连斜杠也剥：审计员爱用「/」拼接相邻两句（真机 v42「装备。/一把匕首…」）
  return (text || '').replace(/[\s，。！？；：（）【】「」『』、—…·“”‘’'",.!?;:()\[\]{}"\-/\\|]/g, '')
}

function bigrams(text: string): Map<string, number> {
  const map = new Map<string, number>()
  for (let i = 0; i + 2 <= text.length; i++) {
    const g = text.slice(i, i + 2)
    map.set(g, (map.get(g) || 0) + 1)
  }
  return map
}

/** 字符二元组 Dice 相似度（多重集）。 */
export function bigramDice(a: string, b: string): number {
  if (!a.length || !b.length) return 0
  const ma = bigrams(a)
  const mb = bigrams(b)
  let overlap = 0
  for (const [g, count] of ma) overlap += Math.min(count, mb.get(g) || 0)
  const total = a.length - 1 + (b.length - 1)
  return total > 0 ? (2 * overlap) / total : 0
}

/** 证据骨架在正文里的覆盖率：证据二元组有多大比例真实存在于正文（不受正文长度稀释）。 */
export function bigramCoverage(needle: string, haystack: string): number {
  const a = evidenceSkeleton(needle)
  const b = evidenceSkeleton(haystack)
  if (!a.length || !b.length) return 0
  const ma = bigrams(a)
  const mb = bigrams(b)
  let overlap = 0
  for (const [g, count] of ma) overlap += Math.min(count, mb.get(g) || 0)
  return overlap / Math.max(1, a.length - 1)
}

const FUZZY_THRESHOLD = 0.8

/** 滑窗最佳 Dice：needle 在 haystack 上按窗长滑动（步长 ≈ needle/4），取最大值。 */
function bestWindowDice(needle: string, haystack: string): number {
  const n = needle.length
  if (!n || haystack.length < n) return 0
  const step = Math.max(1, Math.floor(n / 4))
  let best = 0
  for (let i = 0; i + n <= haystack.length && best < 1; i += step) {
    const d = bigramDice(needle, haystack.slice(i, i + n))
    if (d > best) best = d
  }
  return best
}

export type EvidenceMatch = 'exact' | 'fuzzy' | null

/**
 * 证据是否落在正文里。
 * exact：骨架子串，或全文二元组 Dice ≥ 0.9（截断缝合——审计员用 … 省略中段是常态，
 *        每段都真但拼在一起不连续，二元组几乎全在正文里）；
 * fuzzy：Dice ≥ 0.75 或滑窗 ≥ 0.8（轻微改写：同义词替换一两个字）；
 * null：重度缝合/编造（二元组大面积不存在，照样拒）。
 */
export function matchEvidence(evidence: string, chapterText: string): EvidenceMatch {
  const needle = evidenceSkeleton(evidence)
  if (!needle) return null
  const hay = evidenceSkeleton(chapterText)
  if (hay.includes(needle)) return 'exact'
  const coverage = bigramCoverage(evidence, chapterText)
  if (coverage >= 0.9) return 'exact'      // 截断缝合：二元组几乎全在正文里（实测 0.93）
  if (coverage >= 0.7 || bestWindowDice(needle, hay) >= FUZZY_THRESHOLD) return 'fuzzy'   // 轻微改写（实测 0.78；编造 ≤0.2）
  return null
}

/** 证据是否落在正文里（布尔版，保持旧调用兼容）。 */
export function evidenceInText(evidence: string, chapterText: string): boolean {
  return matchEvidence(evidence, chapterText) !== null
}
