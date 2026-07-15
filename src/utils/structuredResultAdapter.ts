export type StructuredFailureKind = 'syntax' | 'semantic' | 'incomplete'

export interface StructuredValidationIssue {
  path: string
  message: string
}

export type StructuredValidation<T> =
  | { ok: true; value: T }
  | { ok: false; issues: StructuredValidationIssue[] }

export type StructuredValidator<T> = (value: unknown) => StructuredValidation<T>

export interface AdaptStructuredResultOptions {
  rawRef?: string
  retryCount?: number
  fallbackUsed?: string
  finishReason?: string
  partial?: boolean
}

export interface AdaptedAgentResult<T> {
  ok: boolean
  value?: T
  rawRef: string
  validationErrors: string[]
  repairCount: number
  retryCount: number
  fallbackUsed?: string
  finishReason?: string
  failureKind?: StructuredFailureKind
}

interface ParsedJson {
  found: boolean
  value?: unknown
}

/**
 * Parse and validate one model result without inventing missing semantic fields.
 * Semantic retry and provider fallback are orchestration concerns; this adapter
 * only reports why the current attempt cannot be accepted.
 */
export function adaptStructuredResult<T>(
  raw: string,
  validate: StructuredValidator<T>,
  options: AdaptStructuredResultOptions = {}
): AdaptedAgentResult<T> {
  const base = {
    rawRef: options.rawRef ?? 'inline-result',
    validationErrors: [] as string[],
    repairCount: 0,
    retryCount: options.retryCount ?? 0,
    fallbackUsed: options.fallbackUsed,
    finishReason: options.finishReason
  }

  if (options.partial || isIncompleteFinishReason(options.finishReason)) {
    return {
      ...base,
      ok: false,
      failureKind: 'incomplete',
      validationErrors: ['模型输出未完整结束，禁止提交半截结果']
    }
  }

  let parsed = parseFirstJsonValue(raw)
  let repairCount = 0

  if (!parsed.found) {
    const repaired = escapeControlCharsInJsonStrings(raw)
    if (repaired !== raw) {
      repairCount = 1
      parsed = parseFirstJsonValue(repaired)
    }
  }

  if (!parsed.found) {
    return {
      ...base,
      ok: false,
      repairCount,
      failureKind: 'syntax',
      validationErrors: ['未找到可解析的完整 JSON 对象或数组']
    }
  }

  const validation = validate(parsed.value)
  if (!validation.ok) {
    return {
      ...base,
      ok: false,
      repairCount,
      failureKind: 'semantic',
      validationErrors: validation.issues.map(formatValidationIssue)
    }
  }

  return {
    ...base,
    ok: true,
    value: validation.value,
    repairCount
  }
}

function isIncompleteFinishReason(reason: string | undefined): boolean {
  if (!reason) return false
  return /^(length|max_tokens|max_output_tokens|content_filter)$/i.test(reason.trim())
}

function formatValidationIssue(issue: StructuredValidationIssue): string {
  return issue.path ? `${issue.path}: ${issue.message}` : issue.message
}

function parseFirstJsonValue(raw: string): ParsedJson {
  const text = raw.trim()
  if (!text) return { found: false }

  const candidates = new Set<string>([text])
  const unfenced = stripOuterCodeFence(text)
  if (unfenced !== text) candidates.add(unfenced)
  for (const candidate of scanBalancedJsonValues(text)) candidates.add(candidate)

  for (const candidate of candidates) {
    try {
      return { found: true, value: JSON.parse(candidate) }
    } catch {
      // Try the next balanced candidate.
    }
  }

  return { found: false }
}

function stripOuterCodeFence(text: string): string {
  const match = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  return match ? match[1].trim() : text
}

function scanBalancedJsonValues(text: string): string[] {
  const values: string[] = []
  for (let start = 0; start < text.length;) {
    const opener = text[start]
    if (opener !== '{' && opener !== '[') {
      start++
      continue
    }
    const stack: string[] = []
    let inString = false
    let escaped = false
    let end = -1

    for (let index = start; index < text.length; index++) {
      const char = text[index]
      if (inString) {
        if (escaped) {
          escaped = false
        } else if (char === '\\') {
          escaped = true
        } else if (char === '"') {
          inString = false
        }
        continue
      }

      if (char === '"') {
        inString = true
        continue
      }
      if (char === '{' || char === '[') {
        stack.push(char)
        continue
      }
      if (char !== '}' && char !== ']') continue

      const expected = char === '}' ? '{' : '['
      if (stack.pop() !== expected) {
        end = index
        break
      }
      if (stack.length === 0) {
        values.push(text.slice(start, index + 1))
        end = index
        break
      }
    }

    // Never treat a nested object/array as the complete agent result when its
    // outer value is malformed or truncated.
    if (end === -1) break
    start = end + 1
  }
  return values
}

/** Escape only raw JSON control characters while preserving all semantic text. */
export function escapeControlCharsInJsonStrings(raw: string): string {
  let output = ''
  let inString = false
  let escaped = false

  for (const char of raw) {
    if (inString) {
      if (escaped) {
        output += char
        escaped = false
        continue
      }
      if (char === '\\') {
        output += char
        escaped = true
        continue
      }
      if (char === '"') {
        output += char
        inString = false
        continue
      }
      if (char === '\n') {
        output += '\\n'
        continue
      }
      if (char === '\r') {
        output += '\\r'
        continue
      }
      if (char === '\t') {
        output += '\\t'
        continue
      }
      output += char
      continue
    }

    if (char === '"') inString = true
    output += char
  }

  return output
}
