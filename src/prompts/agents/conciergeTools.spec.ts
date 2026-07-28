import { describe, it, expect } from 'vitest'
import { CONCIERGE_TOOL_DOCS, renderConciergeToolDocs } from './conciergeTools'
import { buildConciergeSystemPrompt } from './concierge'
import { selectAvailableToolNames } from '@/utils/toolAvailability'

/**
 * A2-3 深化：43 条散文工具说明约 6400 字符（≈4200 token），占系统提示词大半，
 * 与 JSON schema 的 description 大量重复。但散文版带着 schema 里没有的行为约束
 * （"不要自己追问""默认关""先请示再调"），所以不能删——只能跟着工具表一起做状态门控。
 *
 * 这组测试守的是**拆分无损**：把一大块 prompt 拆成 43 条时最容易出的错是漏条或改字。
 */

describe('CONCIERGE_TOOL_DOCS', () => {
  it('条目数与拆分时一致（漏条会在这里变红）', () => {
    expect(CONCIERGE_TOOL_DOCS).toHaveLength(43)
  })

  it('每条都有工具名与非空说明', () => {
    for (const e of CONCIERGE_TOOL_DOCS) {
      expect(e.tools.length).toBeGreaterThan(0)
      expect(e.doc.startsWith('- ')).toBe(true)
      expect(e.doc.length).toBeGreaterThan(10)
    }
  })

  it('说明里不许残留行尾回车（混合行尾踩过的坑）', () => {
    for (const e of CONCIERGE_TOOL_DOCS) {
      expect(e.doc.includes('\r')).toBe(false)
    }
  })

  it('工具名不重复登记', () => {
    const all = CONCIERGE_TOOL_DOCS.flatMap(e => e.tools)
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('renderConciergeToolDocs', () => {
  it('不传可用清单时给全量（降级/诊断路径不受影响）', () => {
    const full = renderConciergeToolDocs()
    expect(full.split('\n')).toHaveLength(43)
  })

  it('按可用工具筛选', () => {
    const text = renderConciergeToolDocs(['set_seed', 'remember'])
    expect(text).toContain('set_seed')
    expect(text).toContain('remember')
    expect(text).not.toContain('approve_canon')
  })

  it('一条说明覆盖多个工具时，任一可用即保留', () => {
    const entry = CONCIERGE_TOOL_DOCS.find(e => e.tools.length > 1)
    if (!entry) return
    const text = renderConciergeToolDocs([entry.tools[1]])
    expect(text).toContain(entry.tools[0])
  })

  it('空清单渲染成空串，不留孤零零的标题', () => {
    expect(renderConciergeToolDocs([])).toBe('')
  })
})

describe('系统提示词整体', () => {
  const idleTools = selectAvailableToolNames({
    hasBook: false, canStart: true, phase: 'idle', chapterCount: 0, libraryCount: 0, pipelineTaskCount: 0, hasSchedules: false
  })

  it('闲聊态的系统提示词明显短于全量', () => {
    const full = buildConciergeSystemPrompt('状态摘要')
    const gated = buildConciergeSystemPrompt('状态摘要', idleTools)
    expect(gated.length).toBeLessThan(full.length)
    // eslint-disable-next-line no-console
    console.log(`  [系统提示词] 全量 ${full.length} 字符 ≈ ${Math.round(full.length / 1.5)} token；闲聊态 ${gated.length} 字符 ≈ ${Math.round(gated.length / 1.5)} token（省 ${((1 - gated.length / full.length) * 100).toFixed(1)}%）`)
  })

  it('门控不动人设与铁律，只动工具表', () => {
    const gated = buildConciergeSystemPrompt('状态摘要', idleTools)
    expect(gated).toContain('砚秋')
    expect(gated).toContain('行动铁律')
    expect(gated).toContain('说话方式')
    expect(gated).toContain('状态摘要')
  })
})
