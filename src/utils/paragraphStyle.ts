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

/** 独立分隔符行（---/———/……/****）：prompt 规则每章最多 1 处（视角切换/重大时空跳跃专用）。
 *  真机 v42：模型当场景切换万金油用（58 处/15 章，密度 3.3%，超参考上限 10 倍）。 */
export const SEPARATOR_LINE_KEEP = 1
export const SEPARATOR_LINE_RE = /^(?:[*＊]{3,}|[-—_=~·•]{3,}|…{2,})$/

export interface ParagraphStyleFix {
  fixed: string
  /** 被拆开的多句号叙述段数量 */
  splitParagraphs: number
  /** 拆出来的额外段数 */
  extraParagraphs: number
  /** 被替换成逗号的破折号处数 */
  dashesRemoved: number
  /** 被删除的超额独立分隔符行数 */
  separatorLinesRemoved: number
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
  // 独立分隔符行限量：只留第一处，其余整行删除（分隔符行不是句子，不许逗号化）。
  // 被保留的那一行跳过后续破折号限量（它是分隔符不是破折号用法）。
  let sepSeen = 0
  let separatorLinesRemoved = 0
  const kept: string[] = []
  let keptSeparatorLine: string | null = null
  for (const line of out) {
    const compact = line.trim().replace(/\s+/g, '')
    if (compact && SEPARATOR_LINE_RE.test(compact)) {
      sepSeen++
      if (sepSeen <= SEPARATOR_LINE_KEEP) {
        kept.push(line)
        keptSeparatorLine = line
      } else {
        separatorLinesRemoved++
      }
      continue
    }
    kept.push(line)
  }
  // 破折号限量：保留前 EM_DASH_KEEP 处，超出的按语境降级——句尾是悬念收束换省略号
  // （换逗号就成标点错用，真机 v44 实测 13 处逗号结尾段），句中才换逗号（保留的分隔符行不参与）
  let dashSeen = 0
  let dashesRemoved = 0
  const fixed = kept.map(line => {
    if (keptSeparatorLine !== null && line === keptSeparatorLine) return line
    return line.replace(/——/g, (match, offset: number) => {
      dashSeen++
      if (dashSeen <= EM_DASH_KEEP) return '——'
      dashesRemoved++
      return offset + 2 >= line.length ? '…' : '，'
    })
  }).join('\n')
  return { fixed, splitParagraphs, extraParagraphs, dashesRemoved, separatorLinesRemoved }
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
  const sepLines = lines.filter(l => SEPARATOR_LINE_RE.test(l.replace(/\s+/g, ''))).length
  if (sepLines > SEPARATOR_LINE_KEEP) warnings.push(`独立分隔符行 ${sepLines} 处（每章最多 ${SEPARATOR_LINE_KEEP} 处）`)
  return warnings
}
