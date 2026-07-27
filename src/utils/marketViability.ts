// 榜单驱动的选题可行性打分（B2-5，对标须弥）。
//
// 现有采风使能扫榜（G10 已采纳）但只出综述不出分——竞技场三强决赛时公子只能凭
// "哪个听起来更带感"选，缺一维市场侧参考。
//
// ★ 红线：**这是给公子的参考，不是自动裁决。**
// 打分只作为竞技场的一列信息呈现，绝不参与 recommended 的计算——
// 网文的赢面从来不是数据算出来的，让分数替人拍板等于把最该由作者决定的事交给了榜单。
// 与 G2「只做度量与提示，不做自动改技能」是同一个哲学。

export interface RankingDigest {
  /** 榜上正在上量的题材 */
  hotGenres: string[]
  /** 已经很挤的题材（热 ≠ 好进） */
  crowdedGenres: string[]
  /** 头部书验证过的钩子手法 */
  provenHooks: string[]
  updatedAt: string
}

export interface ViabilityScore {
  name: string
  /** 0-100；没有榜单数据时为 null（不瞎猜） */
  score: number | null
  /** 每条加减分的理由——不出黑箱分数 */
  reasons: string[]
}

const BASE_SCORE = 50
const HOT_BONUS = 18
const CROWDED_PENALTY = 15
const HOOK_BONUS = 9

export function parseRankingDigest(raw: string): RankingDigest | null {
  try {
    const d = JSON.parse(raw)
    if (!d || typeof d !== 'object') return null
    const hotGenres = Array.isArray(d.hotGenres) ? d.hotGenres.map(String) : []
    const crowdedGenres = Array.isArray(d.crowdedGenres) ? d.crowdedGenres.map(String) : []
    const provenHooks = Array.isArray(d.provenHooks) ? d.provenHooks.map(String) : []
    // 三样全空 = 空壳，返回 null；空壳会让打分假装有依据
    if (!hotGenres.length && !crowdedGenres.length && !provenHooks.length) return null
    return { hotGenres, crowdedGenres, provenHooks, updatedAt: String(d.updatedAt || '') }
  } catch {
    return null
  }
}

export function scoreViability(
  candidate: { name: string; pitch: string },
  digest: RankingDigest | null
): ViabilityScore {
  if (!digest) {
    return { name: candidate.name, score: null, reasons: ['尚未采风：没有榜单数据，不作臆测'] }
  }
  const pitch = candidate.pitch || ''
  const reasons: string[] = []
  let score = BASE_SCORE

  for (const g of digest.hotGenres) {
    if (g && pitch.includes(g)) {
      score += HOT_BONUS
      reasons.push(`命中上量题材：${g}`)
    }
  }
  for (const g of digest.crowdedGenres) {
    if (g && pitch.includes(g)) {
      score -= CROWDED_PENALTY
      reasons.push(`赛道已拥挤：${g}（热不等于好进，同题材头部太多时新书起量更难）`)
    }
  }
  for (const h of digest.provenHooks) {
    if (h && pitch.includes(h)) {
      score += HOOK_BONUS
      reasons.push(`命中已验证钩子：${h}`)
    }
  }
  if (!reasons.length) reasons.push('与当前榜单无明显交集：可能是空白赛道，也可能是没人写的原因')

  return { name: candidate.name, score: Math.max(0, Math.min(100, score)), reasons }
}

export function formatViabilityForPrompt(scores: readonly ViabilityScore[]): string {
  if (!scores.length) return ''
  const lines = scores.map(s => {
    const head = s.score === null ? `${s.name}：市场分未知` : `${s.name}：市场参考分 ${s.score}`
    return `· ${head}${String.fromCharCode(10)}  ${s.reasons.join('；')}`
  })
  return [
    '【市场参考分（榜单派生，仅供参考——不作裁决依据）】',
    '这一维只是给公子多一个看的角度。网文的赢面不是数据算出来的，',
    '分低的方向照样可能是好书，分高的也可能同质化淹死。选哪条，仍由人拍板。',
    ...lines
  ].join(String.fromCharCode(10))
}
