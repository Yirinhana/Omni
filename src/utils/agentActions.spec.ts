import { describe, it, expect } from 'vitest'
import { parseAgentTurn, validateAction } from './agentActions'

describe('parseAgentTurn', () => {
  it('解析完整回合：reply + action + options', () => {
    const raw = JSON.stringify({
      reply: '好，下一章安排刺客。',
      action: { name: 'inject_viewpoint', args: { text: '下一章让她遇到刺客', scope: 'chapter' } },
      options: [{ label: '看看进度', send: '现在写到哪了' }]
    })
    const t = parseAgentTurn(raw)
    expect(t.reply).toBe('好，下一章安排刺客。')
    expect(t.action).toEqual({ name: 'inject_viewpoint', args: { text: '下一章让她遇到刺客', scope: 'chapter' } })
    expect(t.options).toEqual([{ label: '看看进度', send: '现在写到哪了' }])
    expect(t.problems).toEqual([])
  })

  it('markdown 代码块包裹也能解析（extractJsonFromText 宽容抽取）', () => {
    const raw = '```json\n{"reply":"收到","action":null,"options":[]}\n```'
    expect(parseAgentTurn(raw).reply).toBe('收到')
  })

  it('非 JSON 输出降级为纯文本 reply', () => {
    const t = parseAgentTurn('我直接说了，没按格式来。')
    expect(t.reply).toBe('我直接说了，没按格式来。')
    expect(t.action).toBeNull()
  })

  it('未知 action 丢弃并记 problem，reply 保留', () => {
    const t = parseAgentTurn(JSON.stringify({ reply: 'x', action: { name: 'delete_everything', args: {} } }))
    expect(t.action).toBeNull()
    expect(t.problems.some(p => p.includes('delete_everything'))).toBe(true)
  })

  it('options 过滤非法项且最多 4 个', () => {
    const t = parseAgentTurn(JSON.stringify({
      reply: 'x',
      options: [{ label: 'a', send: '1' }, { label: '' }, { label: 'b', send: '2' }, { label: 'c', send: '3' }, { label: 'd', send: '4' }, { label: 'e', send: '5' }]
    }))
    expect(t.options.length).toBe(4)
    expect(t.options[0]).toEqual({ label: 'a', send: '1' })
  })
})

describe('validateAction', () => {
  it('inject_viewpoint 校验 text 与 scope', () => {
    expect(validateAction('inject_viewpoint', { text: 'x', scope: 'chapter' })).toBeNull()
    expect(validateAction('inject_viewpoint', { text: '', scope: 'chapter' })).toContain('text')
    expect(validateAction('inject_viewpoint', { text: 'x', scope: 'book' })).toContain('scope')
  })
  it('update_volume_outline 校验卷号与指令', () => {
    expect(validateAction('update_volume_outline', { volumeNumber: 3, instruction: '改' })).toBeNull()
    expect(validateAction('update_volume_outline', { volumeNumber: 0, instruction: '改' })).not.toBeNull()
    expect(validateAction('update_volume_outline', { volumeNumber: 2, instruction: '' })).not.toBeNull()
  })
  it('set_volume_review 校验布尔', () => {
    expect(validateAction('set_volume_review', { enabled: true })).toBeNull()
    expect(validateAction('set_volume_review', { enabled: 'yes' })).not.toBeNull()
  })
  it('无参 action 直接通过', () => {
    expect(validateAction('pause_pipeline', {})).toBeNull()
    expect(validateAction('approve_volume', {})).toBeNull()
  })
})
