import { describe, it, expect } from 'vitest'
import {
  GARBAGE_PATTERNS,
  containsGarbagePattern,
  normalizeAuditText,
  parseAuditVerdict,
  parseAuditTotal,
  parseAuditDimension,
  extractJsonFromText
} from './sceneAuditParser'

describe('containsGarbagePattern', () => {
  it('detects every listed pattern', () => {
    for (const p of GARBAGE_PATTERNS) {
      expect(containsGarbagePattern(`前缀 ${p} 后缀`)).toBe(true)
    }
  })

  it('returns false for clean scene output', () => {
    const clean = '===场景1===\n标题: 初见\n描述: 黛玉入贾府\n事件:\n1. 下轿'
    expect(containsGarbagePattern(clean)).toBe(false)
  })

  it('is safe on empty input', () => {
    expect(containsGarbagePattern('')).toBe(false)
  })
})

describe('normalizeAuditText', () => {
  it('replaces full-width punctuation with half-width', () => {
    expect(normalizeAuditText('分数：85')).toBe('分数:85')
    expect(normalizeAuditText('a—b')).toBe('a-b')
    expect(normalizeAuditText('c／d')).toBe('c/d')
    expect(normalizeAuditText('（e）')).toBe('(e)')
  })
  it('is idempotent on already-half-width text', () => {
    expect(normalizeAuditText('score: 85 - ok')).toBe('score: 85 - ok')
  })
  it('is safe on empty input', () => {
    expect(normalizeAuditText('')).toBe('')
  })
})

describe('parseAuditVerdict', () => {
  it('picks up PASS regardless of colon width or case', () => {
    expect(parseAuditVerdict('审核结论: PASS')).toBe('PASS')
    expect(parseAuditVerdict('审核结论：pass')).toBe('PASS')
    expect(parseAuditVerdict('审核结论:PASS')).toBe('PASS')
  })
  it('defaults to FAIL for anything else', () => {
    expect(parseAuditVerdict('审核结论: FAIL')).toBe('FAIL')
    expect(parseAuditVerdict('监制说过了')).toBe('FAIL')
    expect(parseAuditVerdict('')).toBe('FAIL')
  })
})

describe('parseAuditTotal', () => {
  it('extracts total score with either colon width', () => {
    expect(parseAuditTotal('总分: 85')).toBe(85)
    expect(parseAuditTotal('总分：97 分')).toBe(97)
  })
  it('returns null when not present', () => {
    expect(parseAuditTotal('文本里没提到总分字段')).toBeNull()
    expect(parseAuditTotal('')).toBeNull()
  })
})

describe('parseAuditDimension', () => {
  it('parses the "score/max - reason" pattern', () => {
    const text = '剧本忠实度: 35/40 - 场景与原文对应良好'
    expect(parseAuditDimension(text, '剧本忠实度')).toEqual({
      score: 35,
      reason: '场景与原文对应良好'
    })
  })

  it('parses the multi-line reason pattern', () => {
    const text = '场景覆盖率: 25/30\n覆盖了主要剧情节点\n但缺失了一处过渡场景\n\n结局覆盖: 20/30'
    const dim = parseAuditDimension(text, '场景覆盖率')
    expect(dim.score).toBe(25)
    expect(dim.reason).toContain('覆盖了主要剧情节点')
  })

  it('falls back to a bare score/max value', () => {
    expect(parseAuditDimension('结局覆盖: 20/30', '结局覆盖')).toEqual({
      score: 20,
      reason: '合格'
    })
  })

  it('falls back to score-with-分 unit', () => {
    expect(parseAuditDimension('剧本忠实度: 30 分', '剧本忠实度')).toEqual({
      score: 30,
      reason: '合格'
    })
  })

  it('falls back to a bare number after the name', () => {
    expect(parseAuditDimension('剧本忠实度: 30', '剧本忠实度')).toEqual({
      score: 30,
      reason: ''
    })
  })

  it('grabs the first line-level number when everything else fails', () => {
    const text = '注意：剧本忠实度这一维度获得了 25 分。'
    const dim = parseAuditDimension(text, '剧本忠实度')
    expect(dim.score).toBe(25)
    expect(dim.reason).toBe('(自动提取)')
  })

  it('returns 未解析 when no signal at all', () => {
    expect(parseAuditDimension('监制没写这项', '剧本忠实度')).toEqual({
      score: 0,
      reason: '未解析'
    })
  })

  it('is safe on empty input', () => {
    expect(parseAuditDimension('', '剧本忠实度')).toEqual({
      score: 0,
      reason: '未解析'
    })
  })

  it('handles full-width colon in input', () => {
    expect(parseAuditDimension('剧本忠实度：40/40', '剧本忠实度').score).toBe(40)
  })

  it('strips markdown ** wrappers before matching', () => {
    expect(parseAuditDimension('**剧本忠实度**: 32/40', '剧本忠实度').score).toBe(32)
  })
})

describe('extractJsonFromText', () => {
  it('extracts a JSON object embedded in prose', () => {
    const text = '导演决定：\n{"decision":"next_scene","actorOrder":["actor_a","actor_b"]}\n结束'
    const obj = extractJsonFromText(text) as any
    expect(obj?.decision).toBe('next_scene')
    expect(obj?.actorOrder).toEqual(['actor_a', 'actor_b'])
  })

  it('handles JSON containing Chinese characters', () => {
    const obj = extractJsonFromText('{"reasoning":"演绎质量不佳"}') as any
    expect(obj.reasoning).toBe('演绎质量不佳')
  })

  it('returns null when no {} block exists', () => {
    expect(extractJsonFromText('no braces here')).toBeNull()
  })

  it('returns null when JSON.parse throws', () => {
    expect(extractJsonFromText('{ not valid json')).toBeNull()
    expect(extractJsonFromText("{key: 'no quotes'}")).toBeNull()
  })

  it('is safe on empty input', () => {
    expect(extractJsonFromText('')).toBeNull()
  })

  it('JSON 后面跟带花括号的说明文字也能抽出（贪婪匹配会失败的场景）', () => {
    expect(extractJsonFromText('{"a": 1}\n注：{这里还有一对花括号}')).toEqual({ a: 1 })
  })

  it('字符串值里的花括号不干扰平衡扫描', () => {
    expect(extractJsonFromText('前言 {"a": "含}括号", "b": 2} 后记 {x}')).toEqual({ a: '含}括号', b: 2 })
  })

  it('前面有非法花括号块时跳过它找到后面的合法 JSON', () => {
    expect(extractJsonFromText('{无效} {"ok": true}')).toEqual({ ok: true })
  })

  it('被截断的 JSON（无闭合括号）返回 null', () => {
    expect(extractJsonFromText('{"a": 1, "b": "被截断了')).toBeNull()
  })
})
