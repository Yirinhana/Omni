import type { StoryCanon } from './storyCanon'

/** 判断一段文本里的 JSON 是否被截断（未闭合的括号或字符串）。忽略字符串内的括号。 */
export function isTruncatedJson(raw: string): boolean {
  let inStr = false
  let escaped = false
  let curly = 0
  let square = 0
  for (const ch of raw) {
    if (inStr) {
      if (escaped) { escaped = false; continue }
      if (ch === '\\') { escaped = true; continue }
      if (ch === '"') inStr = false
      continue
    }
    if (ch === '"') inStr = true
    else if (ch === '{') curly++
    else if (ch === '}') curly--
    else if (ch === '[') square++
    else if (ch === ']') square--
  }
  return inStr || curly > 0 || square > 0
}

/** canon 必须接地于散文：主角名 + 每张卡名（或别名）都应能在散文里找到；cards 非空。 */
export function assertCanonGrounded(canon: StoryCanon, prose: string): { ok: boolean; issues: string[] } {
  const issues: string[] = []
  const hay = prose || ''
  if (!canon.cards.length) issues.push('canon 没有任何角色卡')
  if (!canon.protagonist || !hay.includes(canon.protagonist)) {
    issues.push(`主角名「${canon.protagonist || '(空)'}」不在散文设定里——疑似译官发明了角色`)
  }
  for (const c of canon.cards) {
    const inProse = hay.includes(c.name) || (c.aliases || []).some(a => a && hay.includes(a))
    if (!inProse) issues.push(`角色「${c.name}」不在散文设定里——疑似发明`)
  }
  return { ok: issues.length === 0, issues }
}
