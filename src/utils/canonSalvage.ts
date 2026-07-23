// canon 分段打捞解析：模型产大 JSON 时局部语法错误（未转义引号/重复键/括号错配）
// 整篇拒收太亏——按顶层 key 独立打捞，能解的段保留，坏段降级缺省（canon 字段皆可缺省，
// 缺省由后续校验进日志）。真机实证：v14 重复 mask 键、v16 未转义引号，均整篇判死。
import { extractJsonFromText } from './sceneAuditParser'
import { escapeControlCharsInJsonStrings } from './agentActions'

/** canon 顶层段落 key（数组段与对象段分开扫） */
const ARRAY_KEYS = ['cards', 'mysteries', 'brightLine', 'darkLine', 'foreshadowPlan'] as const
const OBJECT_KEYS = ['villainPlan', 'endingPlan'] as const

/** 从 "key": 之后做括号平衡扫描（尊重字符串与转义），截出该段的完整 JSON 片段。 */
function sliceSection(text: string, key: string, open: '[' | '{'): string | null {
  const marker = `"${key}"`
  const at = text.indexOf(marker)
  if (at < 0) return null
  const start = text.indexOf(open, at + marker.length)
  if (start < 0) return null
  const close = open === '[' ? ']' : '}'
  let depth = 0
  let inString = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      if (ch === '\\') { i++; continue }
      if (ch === '"') inString = false
      continue
    }
    if (ch === '"') { inString = true; continue }
    if (ch === open) depth++
    else if (ch === close) {
      depth--
      if (depth === 0) return text.slice(start, i + 1)
    }
  }
  return null
}

function tryParse(fragment: string): unknown {
  // 片段本身是平衡切片：先直解（extractJsonFromText 会优先返回内部对象，数组段会被误判）
  try { return JSON.parse(fragment) } catch { /* 走修复路径 */ }
  const direct = extractJsonFromText(fragment)
  if (direct) return direct
  return extractJsonFromText(escapeControlCharsInJsonStrings(fragment))
}

/**
 * 分段打捞：返回 { sections, dropped }。sections 里只有成功解析的 key；dropped 是失败的 key。
 * cards 失败等于全灭（调用方判结构不符）。
 */
export function salvageCanonSections(text: string): { sections: Record<string, unknown>; dropped: string[] } {
  const sections: Record<string, unknown> = {}
  const dropped: string[] = []
  for (const key of ARRAY_KEYS) {
    const fragment = sliceSection(text, key, '[')
    if (!fragment) continue
    const parsed = tryParse(fragment)
    if (Array.isArray(parsed)) sections[key] = parsed
    else dropped.push(key)
  }
  for (const key of OBJECT_KEYS) {
    const fragment = sliceSection(text, key, '{')
    if (!fragment) continue
    const parsed = tryParse(fragment)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) sections[key] = parsed
    else dropped.push(key)
  }
  return { sections, dropped }
}
