import { describe, it, expect } from 'vitest'
import { resolveOutputBudget, MODEL_MAX_OUTPUT, DEFAULT_MAX_OUTPUT } from './modelOutputBudget'

/**
 * 输出预算此前是一堆手写魔数（审计 8192、章节 16384、canon 65536、卷展开 32768），
 * 全部远低于模型官方上限，纯属自我设限——而 v49/v50 连着两轮死在"推演吃光预算、
 * JSON 吐不出来"上，正是这个抠门造成的。
 *
 * 官方数字（2026-07 查证）：
 *   MiniMax-M3        上下文 1M，推荐最大输出 131,072（硬上限 524,288）
 *   DeepSeek-V4 全系  上下文 1M，最大输出 384,000
 *
 * ★ 但有一条是事实约束不是胆小：**输入与输出共享同一个上下文预算**。
 * 输入 90 万 token 时不可能再要 38.4 万输出，所以不能无脑写死最大值——
 * 要按"模型上限"与"这一档活儿实际需要"取小。
 */

describe('MODEL_MAX_OUTPUT', () => {
  it('收录了在用的模型', () => {
    expect(MODEL_MAX_OUTPUT['MiniMax-M3']).toBe(131072)
    expect(MODEL_MAX_OUTPUT['deepseek-v4-pro']).toBe(384000)
    expect(MODEL_MAX_OUTPUT['deepseek-v4-flash']).toBe(384000)
  })
})

describe('resolveOutputBudget', () => {
  it('审计档：远高于旧的 8192，够推演+JSON 有余', () => {
    const b = resolveOutputBudget('audit', 'MiniMax-M3')
    expect(b).toBeGreaterThanOrEqual(32768)
  })

  it('长文档（canon/章节）比审计档更宽', () => {
    expect(resolveOutputBudget('longform', 'MiniMax-M3'))
      .toBeGreaterThan(resolveOutputBudget('audit', 'MiniMax-M3'))
  })

  it('永不超过该模型的官方上限', () => {
    for (const model of Object.keys(MODEL_MAX_OUTPUT)) {
      for (const tier of ['audit', 'chapter', 'longform'] as const) {
        expect(resolveOutputBudget(tier, model)).toBeLessThanOrEqual(MODEL_MAX_OUTPUT[model])
      }
    }
  })

  it('输出上限低的模型自动收窄，不会开出模型给不了的支票', () => {
    const small = resolveOutputBudget('longform', 'MiniMax-M2.7')
    expect(small).toBeLessThanOrEqual(MODEL_MAX_OUTPUT['MiniMax-M2.7'])
  })

  it('未知模型走保守默认，不瞎猜上限', () => {
    const b = resolveOutputBudget('longform', 'some-unknown-model')
    expect(b).toBeLessThanOrEqual(DEFAULT_MAX_OUTPUT)
    expect(b).toBeGreaterThan(0)
  })

  it('不传模型名也要有可用值', () => {
    expect(resolveOutputBudget('audit')).toBeGreaterThan(0)
  })

  it('每一档都明显高于改造前的魔数（这次改造的意义）', () => {
    expect(resolveOutputBudget('audit', 'MiniMax-M3')).toBeGreaterThan(8192)
    expect(resolveOutputBudget('chapter', 'MiniMax-M3')).toBeGreaterThan(16384)
    expect(resolveOutputBudget('longform', 'MiniMax-M3')).toBeGreaterThan(65536)
  })
})
