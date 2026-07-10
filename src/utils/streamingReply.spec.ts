import { describe, it, expect } from 'vitest'
import { extractReplySoFar } from './streamingReply'

describe('extractReplySoFar', () => {
  it('extracts reply from a complete JSON object', () => {
    const json = '{"reply":"你好，公子","action":null,"options":[]}'
    expect(extractReplySoFar(json)).toBe('你好，公子')
  })

  it('extracts partial reply from a half-arrived string mid-stream', () => {
    const partial = '{"reply":"故事开始于一场'
    expect(extractReplySoFar(partial)).toBe('故事开始于一场')
  })

  it('handles escaped quotes inside the reply text', () => {
    const json = String.raw`{"reply":"他说：\"别走\"，然后离开了"`
    expect(extractReplySoFar(json)).toBe('他说："别走"，然后离开了')
  })

  it('handles escaped newlines inside the reply text', () => {
    const json = String.raw`{"reply":"第一行\n第二行"`
    expect(extractReplySoFar(json)).toBe('第一行\n第二行')
  })

  it('returns empty string when there is no reply key yet', () => {
    expect(extractReplySoFar('{"repl')).toBe('')
    expect(extractReplySoFar('{"action":')).toBe('')
  })

  it('returns empty string for empty input', () => {
    expect(extractReplySoFar('')).toBe('')
  })

  it('stops at the first unescaped closing quote', () => {
    const json = '{"reply":"完整回复"} 后面还有别的垃圾'
    expect(extractReplySoFar(json)).toBe('完整回复')
  })

  it('handles escaped backslash before closing quote', () => {
    const json = String.raw`{"reply":"路径是 C:\\"`
    expect(extractReplySoFar(json)).toBe('路径是 C:\\')
  })
})
