import { describe, expect, it } from 'vitest'
import {
  adaptStructuredResult,
  type StructuredValidation,
  type StructuredValidationIssue
} from './structuredResultAdapter'

interface FindingResult {
  summary: string
  findings: Array<{ code: string; evidence: string }>
}

function validateFindingResult(value: unknown): StructuredValidation<FindingResult> {
  const issues: StructuredValidationIssue[] = []
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, issues: [{ path: '$', message: '必须是对象' }] }
  }

  const data = value as Record<string, unknown>
  if (typeof data.summary !== 'string' || !data.summary.trim()) {
    issues.push({ path: '$.summary', message: '缺少非空摘要' })
  }
  if (!Array.isArray(data.findings)) {
    issues.push({ path: '$.findings', message: '必须是数组' })
  } else {
    data.findings.forEach((finding, index) => {
      const item = finding as Record<string, unknown>
      if (!item || typeof item !== 'object') {
        issues.push({ path: `$.findings[${index}]`, message: '必须是对象' })
        return
      }
      if (typeof item.code !== 'string' || !item.code.trim()) {
        issues.push({ path: `$.findings[${index}].code`, message: '缺少问题代码' })
      }
      if (typeof item.evidence !== 'string' || !item.evidence.trim()) {
        issues.push({ path: `$.findings[${index}].evidence`, message: '缺少证据' })
      }
    })
  }

  if (issues.length > 0) return { ok: false, issues }
  return { ok: true, value: value as FindingResult }
}

describe('adaptStructuredResult', () => {
  it('解析并校验纯 JSON 对象', () => {
    const raw = JSON.stringify({ summary: '人物动机成立', findings: [] })
    const result = adaptStructuredResult(raw, validateFindingResult, { rawRef: 'attempt-1' })

    expect(result.ok).toBe(true)
    expect(result.value?.summary).toBe('人物动机成立')
    expect(result.rawRef).toBe('attempt-1')
    expect(result.repairCount).toBe(0)
  })

  it('从代码围栏和说明文字中提取数组或对象', () => {
    const wrapped = '审查如下：\n```json\n{"summary":"通过","findings":[]}\n```\n以上。'
    const objectResult = adaptStructuredResult(wrapped, validateFindingResult)
    const arrayResult = adaptStructuredResult('[{"code":"A"}]', value => (
      Array.isArray(value)
        ? { ok: true, value }
        : { ok: false, issues: [{ path: '$', message: '必须是数组' }] }
    ))

    expect(objectResult.ok).toBe(true)
    expect(arrayResult.ok).toBe(true)
  })

  it('只修复 JSON 字符串中的裸控制字符', () => {
    const raw = '{"summary":"第一行\n第二行","findings":[]}'
    const result = adaptStructuredResult(raw, validateFindingResult)

    expect(result.ok).toBe(true)
    expect(result.value?.summary).toBe('第一行\n第二行')
    expect(result.repairCount).toBe(1)
  })

  it('语义字段缺失时明确失败且不补造审查证据', () => {
    const raw = JSON.stringify({ summary: '发现人物行为异常', findings: [{ code: 'ROLE_LOGIC' }] })
    const result = adaptStructuredResult(raw, validateFindingResult)

    expect(result.ok).toBe(false)
    expect(result.failureKind).toBe('semantic')
    expect(result.value).toBeUndefined()
    expect(result.validationErrors).toContain('$.findings[0].evidence: 缺少证据')
  })

  it('非法或截断 JSON 返回 syntax 失败', () => {
    const result = adaptStructuredResult('{"summary":"未写完', validateFindingResult)

    expect(result.ok).toBe(false)
    expect(result.failureKind).toBe('syntax')
    expect(result.validationErrors[0]).toContain('完整 JSON')
  })

  it('partial 或长度截断优先返回 incomplete，不接受碰巧可解析的内容', () => {
    const raw = JSON.stringify({ summary: '看似完整', findings: [] })

    expect(adaptStructuredResult(raw, validateFindingResult, { partial: true }).failureKind).toBe('incomplete')
    expect(adaptStructuredResult(raw, validateFindingResult, { finishReason: 'length' }).failureKind).toBe('incomplete')
  })

  it('保留重试与 fallback 元数据但不在适配层自行重试', () => {
    const result = adaptStructuredResult('{}', validateFindingResult, {
      retryCount: 1,
      fallbackUsed: 'minimax-m2.7',
      finishReason: 'stop'
    })

    expect(result.retryCount).toBe(1)
    expect(result.fallbackUsed).toBe('minimax-m2.7')
    expect(result.finishReason).toBe('stop')
    expect(result.failureKind).toBe('semantic')
  })
})
