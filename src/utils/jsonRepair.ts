// 容错 JSON 修复：模型长输出里字符串值内未转义的 ASCII 双引号（真机 v16/v19 实证）。
// 启发式（demjson 同款）：字符串内遇到 `"` 时看后随非空白字符——是 , : } ] 或 EOF 则为合法收尾，
// 否则按未转义内嵌引号补上反斜杠。只在"结构良好、仅引号出错"的文本上可靠，不做通用 JSON5。

/** 修补字符串内未转义双引号，返回修复后的文本。 */
export function repairUnescapedQuotesInJson(text: string): string {
  const out: string[] = []
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (!inString) {
      if (ch === '"') inString = true
      out.push(ch)
      continue
    }
    // inString
    if (ch === '\\') {
      out.push(ch)
      if (i + 1 < text.length) out.push(text[++i])
      continue
    }
    if (ch === '"') {
      // 前瞻：下一个非空白字符
      let j = i + 1
      while (j < text.length && /[\s]/.test(text[j])) j++
      const next = j < text.length ? text[j] : ''
      if (next === '' || next === ',' || next === ':' || next === '}' || next === ']') {
        inString = false
        out.push(ch)
      } else {
        out.push('\\"')
      }
      continue
    }
    out.push(ch)
  }
  return out.join('')
}
