import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listeners: new Map<string, (event: { payload: Record<string, unknown> }) => void>(),
  invokeAgentStream: vi.fn(),
  cancelLlmStream: vi.fn(async () => undefined),
  addApiUsage: vi.fn()
}))

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (name: string, callback: (event: { payload: Record<string, unknown> }) => void) => {
    mocks.listeners.set(name, callback)
    return () => mocks.listeners.delete(name)
  })
}))

vi.mock('@/api/llm', () => ({ invokeAgentStream: mocks.invokeAgentStream }))
vi.mock('@/api/ipc', () => ({ cancelLlmStream: mocks.cancelLlmStream }))
vi.mock('@/stores/project', () => ({
  useProjectStore: () => ({ addApiUsage: mocks.addApiUsage })
}))

import { useAgentStream } from './useAgentStream'

describe('useAgentStream telemetry', () => {
  beforeEach(() => {
    mocks.listeners.clear()
    mocks.invokeAgentStream.mockReset()
    mocks.cancelLlmStream.mockClear()
    mocks.addApiUsage.mockClear()
    vi.restoreAllMocks()
  })

  it('records first streamed signal from the start of each normal attempt', async () => {
    let clock = 1_000
    vi.spyOn(Date, 'now').mockImplementation(() => clock)
    mocks.invokeAgentStream.mockImplementation(async (...args: unknown[]) => {
      const streamId = args[4] as string
      clock = 1_125
      mocks.listeners.get('llm-chunk')?.({
        payload: { taskId: 'task-1', streamId, content: '{', fullContent: '{' }
      })
      mocks.listeners.get('llm-done')?.({
        payload: { taskId: 'task-1', streamId, content: '{"ok":true}', usage: { prompt_tokens: 2 } }
      })
      return 'task-1'
    })

    const stream = useAgentStream()
    const result = await stream.invokeStream('planner', {
      system: 'system',
      messages: [{ role: 'user', content: 'prompt' }]
    }, 10_000, undefined, 1)

    expect(result).toMatchObject({ success: true, content: '{"ok":true}', firstTokenMs: 125 })
    expect(mocks.addApiUsage).toHaveBeenCalledWith({ prompt_tokens: 2 })
  })

  it('accumulates delta-only chunks without requiring fullContent', async () => {
    mocks.invokeAgentStream.mockImplementation(async (...args: unknown[]) => {
      const streamId = args[4] as string
      mocks.listeners.get('llm-chunk')?.({ payload: { taskId: 'task-2', streamId, content: '你' } })
      mocks.listeners.get('llm-chunk')?.({ payload: { taskId: 'task-2', streamId, content: '好' } })
      mocks.listeners.get('llm-error')?.({ payload: { taskId: 'task-2', streamId, error: 'test stop' } })
      return 'task-2'
    })

    const stream = useAgentStream()
    const result = await stream.invokeStream('planner', {
      system: 'system',
      messages: [{ role: 'user', content: 'prompt' }]
    }, 10_000, undefined, 1)

    expect(result).toMatchObject({ success: false, content: '你好', error: 'test stop' })
    expect(stream.content.value).toBe('你好')
  })
})
