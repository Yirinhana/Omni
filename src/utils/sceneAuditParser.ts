// 场景解析监制审核输出的纯文本解析器。
//
// 从 useProduction.ts 的 directorParseScenes 里抽出，负责：
// - 侦测总导演输出里的 prompt 回显 / 分析说明（垃圾内容）
// - 归一全角标点，方便正则套 PASS / 总分 / 各维度分数
// - 单个维度分数提取（多套 fallback pattern）
//
// 每个函数都 side-effect free 且不依赖 refs，方便直接 Vitest 覆盖。

/** 总导演容易吐出的 prompt 回显 / 分析说明，任一命中即视为"垃圾输出"要重跑。 */
export const GARBAGE_PATTERNS: readonly string[] = Object.freeze([
  '根据用户的提示', '根据您的提示', '用户提到', '场景9、16缺少',
  '用户要求我', '你已经成功', '请严格按照', '严格按照剧本原文',
  '正在分析您的需求', '我已经成功', 'scene_index', '场景编号缺失',
  '正式场景编号', '请检查场景', '解析结果如下'
])

export function containsGarbagePattern(text: string): boolean {
  if (!text) return false
  return GARBAGE_PATTERNS.some(p => text.includes(p))
}

/**
 * 把审核文本里的全角标点统一成半角，方便后续正则统一处理。
 * 保留原文，只做替换。
 */
export function normalizeAuditText(text: string): string {
  if (!text) return ''
  return text
    .replace(/：/g, ':')
    .replace(/—/g, '-')
    .replace(/—/g, '-')
    .replace(/／/g, '/')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
}

/**
 * 判断审核结论是否 PASS。同时接受"审核结论: PASS"以及 "审核结论：PASS"。
 * 大小写不敏感。
 */
export function parseAuditVerdict(text: string): 'PASS' | 'FAIL' {
  const normalized = normalizeAuditText(text)
  return /审核结论\s*:\s*PASS/i.test(normalized) ? 'PASS' : 'FAIL'
}

/** 从审核文本里抓 "总分: N" —— 找不到返回 null，让调用方自己决定降级策略。 */
export function parseAuditTotal(text: string): number | null {
  const normalized = normalizeAuditText(text)
  const m = normalized.match(/总分\s*:\s*(\d+)/)
  return m ? parseInt(m[1], 10) : null
}

export interface DimensionScore {
  score: number
  reason: string
}

/**
 * 从审核文本里提取指定维度的得分。多套 fallback：
 *  1. `<name>: 30/40 - 理由`
 *  2. `<name>: 30/40\n多行理由`
 *  3. `<name>: 30/40`
 *  4. `<name>: 30 分`
 *  5. `<name>: 30`
 *  6. 整行内出现 name 时，抓行内第一个数字
 * 全部失败返回 `{ score: 0, reason: '未解析' }`。
 */
export function parseAuditDimension(text: string, name: string): DimensionScore {
  if (!text) return { score: 0, reason: '未解析' }
  const clean = normalizeAuditText(text.replace(/\*\*/g, ''))
  const escapedName = escapeRegex(name)

  const patterns: Array<RegExp> = [
    // 1. <name>: 30/40 - 理由
    new RegExp(escapedName + '\\s*:\\s*(\\d+)\\s*\\/\\s*\\d+\\s*[-]\\s*(.+)'),
    // 2. <name>: 30/40\n多行理由（直到空行 / 下一维度 / 分节标题）
    new RegExp(
      escapedName + '\\s*:\\s*(\\d+)\\s*\\/\\s*\\d+\\s*\\n([\\s\\S]+?)(?=\\n\\n|\\n[\\u4e00-\\u9fa5]+:|\\n缺失|\\n编造|\\n理由|$)'
    ),
    // 3. <name>: 30/40
    new RegExp(escapedName + '\\s*:\\s*(\\d+)\\s*\\/\\s*\\d+'),
    // 4. <name>: 30 分
    new RegExp(escapedName + '\\s*:\\s*(\\d+)\\s*分'),
    // 5. <name>: 30
    new RegExp(escapedName + '\\s*:\\s*(\\d+)')
  ]

  for (let i = 0; i < patterns.length; i++) {
    const m = clean.match(patterns[i])
    if (!m) continue
    const score = parseInt(m[1], 10)
    if (i === 0) return { score, reason: m[2].trim() }
    if (i === 1) return { score, reason: m[2].trim().split('\n').join(' ').slice(0, 100) }
    if (i === 2 || i === 3) return { score, reason: '合格' }
    return { score, reason: '' }
  }

  // 6. 兜底：整行匹配 name，抓行里第一个数字
  const nameRegex = new RegExp('.*' + escapedName + '.*', 'i')
  for (const line of clean.split('\n')) {
    if (!nameRegex.test(line)) continue
    const nums = line.match(/\d+/g)
    if (nums && nums.length > 0) {
      return { score: parseInt(nums[0], 10), reason: '(自动提取)' }
    }
  }

  return { score: 0, reason: '未解析' }
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 从模型输出里抓第一个 JSON 对象。宽容处理：
 * - 允许 JSON 前后有 markdown / 说明文字
 * - 允许（且期待）JSON 内部包含中文
 * - JSON.parse 失败返回 null
 *
 * 用于总导演/监制返回的结构化决策解析。
 */
export function extractJsonFromText(text: string): unknown {
  if (!text) return null
  // 快路径：首 { 到末 } 贪婪匹配，大多数输出是纯 JSON
  const match = text.match(/\{[\s\S]*\}/)
  if (match) {
    try { return JSON.parse(match[0]) } catch { /* 走平衡扫描 */ }
  }
  // 慢路径：从每个 { 起做括号平衡扫描（尊重字符串与转义），
  // 处理"JSON 后面还有带花括号的说明文字"这类贪婪匹配必挂的输出
  for (let start = text.indexOf('{'); start !== -1; start = text.indexOf('{', start + 1)) {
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
      if (ch === '{') depth++
      else if (ch === '}') {
        depth--
        if (depth === 0) {
          try { return JSON.parse(text.slice(start, i + 1)) } catch { break }
        }
      }
    }
  }
  return null
}
