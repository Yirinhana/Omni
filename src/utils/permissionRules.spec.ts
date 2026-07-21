import { describe, it, expect } from 'vitest'
import { resolveDecision, DEFAULT_PERMISSION_RULES } from './permissionRules'

describe('resolveDecision', () => {
  it('默认规则：读查全放行，三个请示项命中', () => {
    expect(resolveDecision(undefined, 'web_search')).toBe('allow')
    expect(resolveDecision(undefined, 'update_canon')).toBe('ask')
    expect(resolveDecision(undefined, 'author_setting')).toBe('ask')
    expect(resolveDecision(undefined, 'kb_push')).toBe('ask')
  })

  it('后写优先：用户规则覆盖默认', () => {
    const rules = [...DEFAULT_PERMISSION_RULES, { tool: 'kb_push', decision: 'allow' as const }]
    expect(resolveDecision(rules, 'kb_push')).toBe('allow')
  })

  it('deny 规则生效', () => {
    const rules = [...DEFAULT_PERMISSION_RULES, { tool: 'delete_book', decision: 'deny' as const }]
    // delete_book 有自带确认流，规则表不接管 → allow（走原哨兵）
    expect(resolveDecision(rules, 'delete_book')).toBe('allow')
    const rules2 = [...DEFAULT_PERMISSION_RULES, { tool: 'kb_push', decision: 'deny' as const }]
    expect(resolveDecision(rules2, 'kb_push')).toBe('deny')
  })

  it('不在表里的工具 allow', () => {
    expect(resolveDecision([{ tool: 'update_canon', decision: 'deny' }], 'read_chapter')).toBe('allow')
  })
})
