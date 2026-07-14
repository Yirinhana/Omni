import { describe, it, expect } from 'vitest'
import { explainPipelineError } from './errorExplain'

describe('explainPipelineError', () => {
  it('设定/canon 类错误 → 设定生成失败解释 + 重定设定选项', () => {
    const r = explainPipelineError('故事 canon 两次尝试均失败：canon 输出无法解析')
    expect(r.summary).toContain('设定')
    expect(r.options.some(o => o.label.includes('设定'))).toBe(true)
  })
  it('余额类错误 → 余额解释', () => {
    const r = explainPipelineError('insufficient_balance 402 账户余额不足')
    expect(r.summary).toContain('余额')
    expect(r.options[0].send).toContain('继续')
  })
  it('网络类错误 → 网络解释', () => {
    const r = explainPipelineError('stream idle timeout / ECONNRESET 连接中断')
    expect(r.summary).toContain('网络')
  })
  it('未知错误 → 通用解释，仍给重试', () => {
    const r = explainPipelineError('some weird thing')
    expect(r.options.length).toBeGreaterThan(0)
    expect(r.summary.length).toBeGreaterThan(0)
  })
  it('空错误不崩', () => {
    expect(explainPipelineError('').options.length).toBeGreaterThan(0)
  })
})
