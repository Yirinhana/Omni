// 段落文风确定性校正（公子实测 v39：prompt 里写了"一段一个句号/破折号≤2"，史官不当回事——
// 规则没有牙齿。学 canonGuard：不再求模型自觉，写完直接程序化拆段、限破折号）。

/** 对白行起始符（对白段天然多句，不拆） */
const DIALOGUE_OPENERS = ['"', '“', '「', '『']

function isDialogueLine(line: string): boolean {
  return DIALOGUE_OPENERS.some(opener => line.startsWith(opener))
}

/** 行内是否嵌了引语（叙述行里夹对话，拆段可能把引语劈开——宁可放过） */
function hasEmbeddedQuote(line: string): boolean {
  return /[「『“"]/.test(line)
}

/** 破折号每章保留上限（与 chronicler prompt "全章最多 2 处"一致） */
export const EM_DASH_KEEP = 2

export interface ParagraphStyleFix {
  fixed: string
  /** 被拆开的多句号叙述段数量 */
  splitParagraphs: number
  /** 拆出来的额外段数 */
  extraParagraphs: number
  /** 被替换成逗号的破折号处数 */
  dashesRemoved: number
}

/**
 * 程序化段落校正：
 * 1) 非对白、未嵌引语的叙述行含多个「。」→ 在每个句号处拆成独立段（一段一个句号）；
 * 2) 全文「——」超过 EM_DASH_KEEP 处 → 超出的替换为「，」（场景断裂/重击之外不许用）。
 */
export function fixParagraphStyle(body: string): ParagraphStyleFix {
  const lines = (body || '').split('\n')
  const out: string[] = []
  let splitParagraphs = 0
  let extraParagraphs = 0
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || isDialogueLine(line) || hasEmbeddedQuote(line)) {
      out.push(rawLine)
      continue
    }
    // 按「。」切分，保留句号在各段尾部；末尾不足一句的残段并入最后一段
    if ((line.match(/。/g) || []).length > 1) {
      const segments = line.split('。').filter(s => s.trim())
      const rebuilt = segments.map((s, i) => (i < segments.length - 1 || line.endsWith('。') ? s.trim() + '。' : s.trim()))
      for (const seg of rebuilt) out.push(seg)
      splitParagraphs++
      extraParagraphs += rebuilt.length - 1
    } else {
      out.push(rawLine)
    }
  }
  let fixed = out.join('\n')
  // 破折号限量：保留前 EM_DASH_KEEP 处，超出的换成逗号
  let dashSeen = 0
  let dashesRemoved = 0
  fixed = fixed.replace(/——/g, () => {
    dashSeen++
    if (dashSeen <= EM_DASH_KEEP) return '——'
    dashesRemoved++
    return '，'
  })
  return { fixed, splitParagraphs, extraParagraphs, dashesRemoved }
}

/** 只查不改（红标文案）：多句号叙述段与破折号超限。 */
export function checkParagraphStyle(body: string): string[] {
  const warnings: string[] = []
  if (!body) return warnings
  const lines = body.split('\n').map(l => l.trim()).filter(Boolean)
  const multi = lines.filter(l => !isDialogueLine(l) && !hasEmbeddedQuote(l) && (l.match(/。/g) || []).length > 1)
  if (multi.length) warnings.push(`${multi.length} 个叙述段含多个句号（一段只许收一个句号）`)
  const dashes = (body.match(/——/g) || []).length
  if (dashes > EM_DASH_KEEP) warnings.push(`破折号 ${dashes} 处（全章最多 ${EM_DASH_KEEP} 处）`)
  return warnings
}
