const PRECISION_PATTERN = /(?:\d+(?:\.\d+)?|[零〇一二三四五六七八九十百千万两]+)(?:点(?:\d+|[零〇一二三四五六七八九十百千万两]+)分?|分钟|小时|秒|天|日|周|月|年|次|倍|公里|米|号|度)/g

const COMMON_QUANTIFIERS = /^(?:一|两|二|三|几|多)(?:次|天|日|秒|年)$/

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

/** 中文数字转阿拉伯：逐位式（三一四→314）与常见位值式（三百一十四→314、二十三→23）。 */
function arabicizeDigits(claim: string): string {
  const match = claim.match(/^([零〇一二三四五六七八九十百千两]+)(.*)$/)
  if (!match) return claim
  const [, numeral, unit] = match
  if (!/[十百千]/.test(numeral)) {
    return numeral.replace(/[零〇一二三四五六七八九]/g, ch => DIGIT_MAP[ch] ?? ch) + unit
  }
  const value = positionalToNumber(numeral)
  return value === null ? claim : `${value}${unit}`
}

/** 位值式解析（支持到千位；两按 2）：三百一十四→314、二十三→23、一百零五→105。 */
function positionalToNumber(numeral: string): number | null {
  const digits: Record<string, number> = {
    零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9
  }
  const units: Record<string, number> = { 十: 10, 百: 100, 千: 1000 }
  let total = 0
  let current = 0
  for (const ch of numeral) {
    if (ch in digits) {
      current = current * 10 + digits[ch]
    } else if (ch in units) {
      total += (current === 0 ? 1 : current) * units[ch]
      current = 0
    } else {
      return null
    }
  }
  return total + current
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
