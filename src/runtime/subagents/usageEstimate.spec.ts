import { describe, expect, it } from 'vitest'
import { withEstimatedUsage } from './usageEstimate'
import type { SubagentStreamRequest } from './vueStreamClient'

const request: SubagentStreamRequest = {
  system: '一'.repeat(300),
  messages: [{ role: 'user', content: '二'.repeat(1200) }]
}

describe('withEstimatedUsage', () => {
  it('供应商未返回 usage 时按字符估算并标记 estimated', () => {
    const outcome = withEstimatedUsage(request, { success: true, content: '三'.repeat(600) })
    expect(outcome.usage?.estimated).toBe(true)
    expect(outcome.usage?.prompt_tokens).toBe(1000)
    expect(outcome.usage?.completion_tokens).toBe(400)
  })

  it('供应商已返回实测 token 时原样保留不覆盖', () => {
    const real = { success: true, content: 'x', usage: { prompt_tokens: 123, completion_tokens: 45 } }
    expect(withEstimatedUsage(request, real)).toBe(real)
  })

  it('失败结果不做估算', () => {
    const failed = { success: false, content: '', error: 'boom' }
    expect(withEstimatedUsage(request, failed)).toBe(failed)
  })
})
