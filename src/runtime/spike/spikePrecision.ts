const PRECISION_PATTERN = /(?:\d+(?:\.\d+)?|[零〇一二三四五六七八九十百千万两]+)(?:点(?:\d+|[零〇一二三四五六七八九十百千万两]+)分?|分钟|小时|秒|天|日|周|月|年|次|倍|公里|米|号|度)/g

const COMMON_QUANTIFIERS = /^(?:一|两|二|几|多)(?:次|天|秒)$/

export function extractPrecisionClaims(text: string): string[] {
  return [...text.matchAll(PRECISION_PATTERN)]
    .filter(match => !isLexicalSurroundings(text, match))
    .map(match => match[0])
    .filter(claim => !COMMON_QUANTIFIERS.test(claim))
}

export function unsupportedPrecisionClaims(text: string, authorityText: string): string[] {
  const normalizedAuthority = authorityText.replace(/\s/g, '')
  return extractPrecisionClaims(text)
    .filter(claim => !normalizedAuthority.includes(claim)
      && !normalizedAuthority.includes(arabicizeDigits(claim)))
}

const DIGIT_MAP: Record<string, string> = {
  零: '0', 〇: '0', 一: '1', 二: '2', 三: '3', 四: '4',
  五: '5', 六: '6', 七: '7', 八: '8', 九: '9'
}

/** 逐位式中文数字转阿拉伯（三一四→314）；含十百千万两的位值式保持原样。 */
function arabicizeDigits(claim: string): string {
  if (/[十百千万两]/.test(claim)) return claim
  return claim.replace(/[零〇一二三四五六七八九]/g, ch => DIGIT_MAP[ch] ?? ch)
}

function isLexicalSurroundings(text: string, match: RegExpMatchArray): boolean {
  const start = match.index ?? 0
  // “大一号/小一号”是尺寸惯用语，不是编号。
  if (/^[一两二]号$/.test(match[0]) && /[大小]$/.test(text.slice(Math.max(0, start - 1), start))) {
    return true
  }
  if (match[0] !== '四周') return false
  const before = text.slice(Math.max(0, start - 5), start)
  const after = text.slice(start + match[0].length, start + match[0].length + 2)
  const durationCue = /(?:历经|经过|持续|整整|足足|约|近|满)$/.test(before) || /^(?:后|前|内|来|左右)/.test(after)
  return !durationCue
}
