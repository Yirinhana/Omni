import { describe, it, expect } from 'vitest'
import { toProviderMessages, type HistoryEntry } from './providerHistory'

/**
 * 工具调用的协议保真：assistant.tool_calls 与 role:"tool" 成对回灌。
 * 旧实现只把工具结果拍平成 role:"user" 的【系统观察】文本，她看不见自己上一轮
 * 调了哪个工具、传了什么参数——所以才需要 recentActionKeys 在外部做自旋熔断。
 */

const call = (id: string, name: string, args: Record<string, unknown> = {}) => ({ id, name, args })

describe('toProviderMessages（native 模式）', () => {
  it('用户与助手的普通消息原样映射', () => {
    const msgs: HistoryEntry[] = [
      { role: 'user', text: '开一本新书' },
      { role: 'assistant', text: '这便落种。' }
    ]
    expect(toProviderMessages(msgs, 'native')).toEqual([
      { role: 'user', content: '开一本新书' },
      { role: 'assistant', content: '这便落种。' }
    ])
  })

  it('不带工具的系统观察仍走 user 通道', () => {
    const out = toProviderMessages([{ role: 'note', text: '管线已暂停' }], 'native')
    expect(out).toEqual([{ role: 'user', content: '【系统观察】管线已暂停' }])
  })

  it('工具调用挂到紧邻的 assistant 上，结果成对跟随', () => {
    const out = toProviderMessages([
      { role: 'assistant', text: '这便去读。' },
      { role: 'note', text: '读取第 1 章', toolCall: call('c1', 'read_chapter', { number: 1 }), toolResult: '第一章正文…' }
    ], 'native')

    expect(out).toEqual([
      {
        role: 'assistant',
        content: '这便去读。',
        tool_calls: [{ id: 'c1', type: 'function', function: { name: 'read_chapter', arguments: '{"number":1}' } }]
      },
      { role: 'tool', tool_call_id: 'c1', content: '第一章正文…' }
    ])
  })

  it('她没说话就直接调工具时，补一条空 content 的 assistant 承载 tool_calls', () => {
    const out = toProviderMessages([
      { role: 'user', text: '暂停' },
      { role: 'note', text: '暂停管线', toolCall: call('c2', 'pause_pipeline'), toolResult: '已暂停' }
    ], 'native')

    expect(out[1]).toEqual({
      role: 'assistant',
      content: '',
      tool_calls: [{ id: 'c2', type: 'function', function: { name: 'pause_pipeline', arguments: '{}' } }]
    })
    expect(out[2]).toEqual({ role: 'tool', tool_call_id: 'c2', content: '已暂停' })
  })

  it('同一条 assistant 后面接两次工具调用时，各自独立成对（不塞进同一条）', () => {
    const out = toProviderMessages([
      { role: 'assistant', text: '两件事一并办。' },
      { role: 'note', text: '暂停', toolCall: call('c1', 'pause_pipeline'), toolResult: '已暂停' },
      { role: 'note', text: '记下', toolCall: call('c2', 'remember', { text: '无cp' }), toolResult: '已记下' }
    ], 'native')

    expect(out).toHaveLength(4)
    expect(out[0].tool_calls?.[0].id).toBe('c1')
    expect(out[1]).toEqual({ role: 'tool', tool_call_id: 'c1', content: '已暂停' })
    expect(out[2]).toEqual({
      role: 'assistant',
      content: '',
      tool_calls: [{ id: 'c2', type: 'function', function: { name: 'remember', arguments: '{"text":"无cp"}' } }]
    })
    expect(out[3]).toEqual({ role: 'tool', tool_call_id: 'c2', content: '已记下' })
  })

  it('工具没有回执时 content 用占位，不留空字段', () => {
    const out = toProviderMessages([
      { role: 'note', text: '导出', toolCall: call('c3', 'export_book') }
    ], 'native')
    expect(out[1].role).toBe('tool')
    expect(out[1].content.length).toBeGreaterThan(0)
  })
})

describe('toProviderMessages（flat 降级模式）', () => {
  it('供应商不支持 tools 时，工具结果拍平成系统观察，不发 tool 角色', () => {
    const out = toProviderMessages([
      { role: 'assistant', text: '这便去读。' },
      { role: 'note', text: '读取第 1 章', toolCall: call('c1', 'read_chapter', { number: 1 }), toolResult: '第一章正文…' }
    ], 'flat')

    expect(out.some(m => m.role === 'tool')).toBe(false)
    expect(out.some(m => m.tool_calls)).toBe(false)
    expect(out[out.length - 1].content).toContain('第一章正文…')
  })

  it('降级模式下也要让她看见自己调了哪个工具', () => {
    const out = toProviderMessages([
      { role: 'note', text: '读取第 1 章', toolCall: call('c1', 'read_chapter', { number: 1 }), toolResult: '正文…' }
    ], 'flat')
    expect(out[0].content).toContain('read_chapter')
  })
})
