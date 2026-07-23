import { describe, it, expect } from 'vitest'
import { repairUnescapedQuotesInJson } from './jsonRepair'

describe('repairUnescapedQuotesInJson', () => {
  it('字符串内未转义引号被修复', () => {
    const bad = '{"speechStyle": "所有回答以"按照规程"开头，语速不快"}'
    const fixed = repairUnescapedQuotesInJson(bad)
    expect(() => JSON.parse(fixed)).not.toThrow()
    expect(JSON.parse(fixed).speechStyle).toBe('所有回答以"按照规程"开头，语速不快')
  })
  it('合法 JSON 不受影响', () => {
    const good = '{"a": "x", "b": [1, {"c": "y"}]}'
    expect(repairUnescapedQuotesInJson(good)).toBe(good)
  })
  it('键名中的引号不误伤（结构引号正确识别）', () => {
    const s = '{"name": "他说"你好"然后走了", "next": 1}'
    const fixed = repairUnescapedQuotesInJson(s)
    expect(JSON.parse(fixed).name).toBe('他说"你好"然后走了')
  })
})
