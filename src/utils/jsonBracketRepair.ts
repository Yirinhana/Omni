// 括号配对修复（真机 v40 实证）：模型深层嵌套输出会多发闭合括号——
// 对象该收 `}` 的地方写成 `}]`（核心层 attributes、暗线层 mask 连挂两次，四层解析防线全灭）。
// 栈式扫描（尊重字符串字面量与转义）：闭合括号与栈顶不匹配即丢弃；结尾栈未空则补全。
// 只在"结构基本良好、仅括号多发/少发"的文本上可靠，不动字符串内容。

/** 修补 JSON 文本里不匹配的多余闭合括号（尾部未闭合则补全），返回修复后的文本。 */
export function repairUnmatchedBracketsInJson(text: string): string {
  const out: string[] = []
  const stack: string[] = []   // 期望的闭合括号序列
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      out.push(ch)
      if (ch === '\\') {
        if (i + 1 < text.length) out.push(text[++i])
      } else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') { inString = true; out.push(ch); continue }
    if (ch === '{') { stack.push('}'); out.push(ch); continue }
    if (ch === '[') { stack.push(']'); out.push(ch); continue }
    if (ch === '}' || ch === ']') {
      if (stack.length && stack[stack.length - 1] === ch) {
        stack.pop()
        out.push(ch)
      } else if (ch === '}' && stack.length && stack[stack.length - 1] === ']') {
        // 少发闭合：{"a":[1,2} 是 `]` 被吃了——先补 `]` 再收 `}`
        while (stack.length && stack[stack.length - 1] !== '}') {
          out.push(stack.pop()!)
        }
        stack.pop()
        out.push(ch)
      }
      // 其余错配一律丢弃（真机 v40 病：对象收 `}` 后多发 `]`——若把 `]` 当成"提前收数组"，
      // 会把后续字段切出根对象变成 Extra data，静默丢内容比判死更可怕）
      continue
    }
    out.push(ch)
  }
  // 尾部未闭合：补全剩余括号
  while (stack.length) out.push(stack.pop()!)
  return out.join('')
}
