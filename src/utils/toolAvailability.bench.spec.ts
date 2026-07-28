import { describe, it, expect } from 'vitest'
import { buildToolsParam, AGENT_TOOL_SCHEMAS } from './agentToolSchemas'
import { type ToolAvailabilityState } from './toolAvailability'

/** 门控效果实测：不是"应该省"，而是"省了多少"。数字变了这里会红，逼着重新审。 */

const chars = (state?: ToolAvailabilityState) => JSON.stringify(buildToolsParam(state)).length
const tok = (n: number) => Math.round(n / 1.5)

const idle: ToolAvailabilityState = {
  hasBook: false, canStart: true, phase: 'idle', chapterCount: 0, libraryCount: 0, pipelineTaskCount: 0, hasSchedules: false
}
const writing: ToolAvailabilityState = {
  hasBook: true, canStart: false, phase: 'writing-chapters', chapterCount: 12, libraryCount: 4, pipelineTaskCount: 0, hasSchedules: false
}

describe('工具表门控的实际开销', () => {
  // 这条断言的用处：新增工具必然在这里变红，逼着重新看一眼门控分组有没有跟上
  it('全量是 53 个工具', () => {
    expect(AGENT_TOOL_SCHEMAS.length).toBe(53)
  })

  it('闲聊态砍掉过半工具', () => {
    const n = buildToolsParam(idle).length
    expect(n).toBeLessThanOrEqual(26)
    console.log(`  [闲聊态] ${n}/${AGENT_TOOL_SCHEMAS.length} 个工具，${chars(idle)} 字符 ≈ ${tok(chars(idle))} token（全量 ${tok(chars())} token）`)
  })

  it('写作态仍保留绝大多数工具（不牺牲能力）', () => {
    const n = buildToolsParam(writing).length
    expect(n).toBeGreaterThanOrEqual(40)
    console.log(`  [写作态] ${n}/${AGENT_TOOL_SCHEMAS.length} 个工具，${chars(writing)} 字符 ≈ ${tok(chars(writing))} token`)
  })

  it('闲聊态相对全量至少省三成', () => {
    const saved = 1 - chars(idle) / chars()
    console.log(`  [省幅] 闲聊态 ${(saved * 100).toFixed(1)}%`)
    expect(saved).toBeGreaterThan(0.3)
  })
})
