// 从可能不完整的 JSON 文本里抽取 "reply":"..." 字段已到达的部分，供打字机效果流式渲染用。
const REPLY_KEY = '"reply":"'

export function extractReplySoFar(partialJson: string): string {
  if (!partialJson) return ''
  const start = partialJson.indexOf(REPLY_KEY)
  if (start === -1) return ''

  let i = start + REPLY_KEY.length
  let out = ''
  while (i < partialJson.length) {
    const ch = partialJson[i]
    if (ch === '\\') {
      const next = partialJson[i + 1]
      if (next === undefined) break // 转义序列被截断，等下一批数据
      switch (next) {
        case 'n': out += '\n'; break
        case 't': out += '\t'; break
        case 'r': out += '\r'; break
        case '"': out += '"'; break
        case '\\': out += '\\'; break
        case '/': out += '/'; break
        default: out += next
      }
      i += 2
      continue
    }
    if (ch === '"') break
    out += ch
    i += 1
  }
  return out
}
