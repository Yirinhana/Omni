import { describe, it, expect } from 'vitest'
import {
  SUBAGENT_TOOL_SCHEMAS,
  isSubagentToolAllowed,
  parseSubagentArgs,
  MAX_SUBAGENT_ROUNDS
} from './subagentTools'

/**
 * A2-4：子代理此前是"单发 prompt"——无工具、无循环，拿不到书里的任何实际内容，
 * 只能靠派发时喂进去的那点 context 干活。GOAL 写的"指挥子代理"因此一直没兑现。
 *
 * 给它们**只读**工具：能查书、查台账、查设定，但一律不能写。
 * 只读是硬边界——子代理没有权限体系、没有确认流，给写权限等于给了一条绕过所有闸门的路。
 */

describe('SUBAGENT_TOOL_SCHEMAS', () => {
  it('只给只读工具', () => {
    const names = SUBAGENT_TOOL_SCHEMAS.map(t => t.function.name)
    expect(names).toContain('read_chapter')
    expect(names).toContain('list_foreshadows')
    expect(names).toContain('read_canon')
  })

  it('一个写工具都不许有', () => {
    const names = SUBAGENT_TOOL_SCHEMAS.map(t => t.function.name)
    const writers = ['rewrite_chapter', 'update_canon', 'set_seed', 'delete_book', 'author_setting',
      'foreshadow_add', 'kb_push', 'cancel_pipeline', 'dispatch_subagent']
    for (const w of writers) expect(names, `${w} 不该出现在子代理工具表`).not.toContain(w)
  })

  it('不许递归派子代理（无限套娃）', () => {
    expect(isSubagentToolAllowed('dispatch_subagent')).toBe(false)
  })
})

describe('isSubagentToolAllowed', () => {
  it('白名单内放行', () => {
    expect(isSubagentToolAllowed('read_chapter')).toBe(true)
  })

  it('白名单外一律拒绝——含主循环里合法的写工具', () => {
    expect(isSubagentToolAllowed('rewrite_chapter')).toBe(false)
    expect(isSubagentToolAllowed('update_canon')).toBe(false)
    expect(isSubagentToolAllowed('')).toBe(false)
    expect(isSubagentToolAllowed('read_chapter_evil')).toBe(false)
  })
})

describe('parseSubagentArgs', () => {
  it('解析合法 JSON 参数', () => {
    expect(parseSubagentArgs('{"number":3}')).toEqual({ number: 3 })
  })

  it('空参数当空对象（无参工具常见）', () => {
    expect(parseSubagentArgs('')).toEqual({})
    expect(parseSubagentArgs('{}')).toEqual({})
  })

  it('坏 JSON 返回 null 而不是抛异常——子代理跑挂不该拖垮主循环', () => {
    expect(parseSubagentArgs('{number:')).toBeNull()
    expect(parseSubagentArgs('not json')).toBeNull()
  })

  it('非对象 JSON 也判 null', () => {
    expect(parseSubagentArgs('[1,2]')).toBeNull()
    expect(parseSubagentArgs('"x"')).toBeNull()
  })
})

describe('循环预算', () => {
  it('有上限，防止子代理自己转圈烧钱', () => {
    expect(MAX_SUBAGENT_ROUNDS).toBeGreaterThan(1)
    expect(MAX_SUBAGENT_ROUNDS).toBeLessThanOrEqual(5)
  })
})
