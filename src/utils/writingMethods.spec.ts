import { describe, it, expect } from 'vitest'
import {
  DEFAULT_WRITING_METHODS,
  parseWritingMethods,
  addWritingMethod,
  toggleWritingMethod,
  removeWritingMethod,
  formatMethodsForPrompt,
  type WritingMethod
} from './writingMethods'

/**
 * C-5 写法资产化（G10 遗留，归 G7.9 技能飞轮范围）。
 * 此前网文手法库是 styleExemplar.ts 里的一个硬编码常量 STYLE_METHOD_BLOCK——
 * 拆书官/采风使提炼出新写法没地方放，也没法针对某本书停用不合适的手法
 * （比如无 cp 的书用不上"感情线钩子"）。
 *
 * 资产化 = 常量变数据：可增删、可启停、可绑到具体书。默认全启用，行为与今天一致。
 */

const m = (over: Partial<WritingMethod>): WritingMethod => ({
  id: 'x', name: 'n', content: 'c', enabled: true, createdAt: '', ...over
})

describe('DEFAULT_WRITING_METHODS', () => {
  it('原有四条手法一条不少（钩子/反转/情绪弧线/对白分工）', () => {
    const names = DEFAULT_WRITING_METHODS.map(x => x.name)
    expect(names).toEqual(expect.arrayContaining(['钩子技法', '反转工具箱', '情绪弧线', '对白写法']))
  })

  it('默认全部启用——迁移后行为与硬编码时代一致', () => {
    expect(DEFAULT_WRITING_METHODS.every(x => x.enabled)).toBe(true)
  })

  it('默认手法都不绑书（全局生效）', () => {
    expect(DEFAULT_WRITING_METHODS.every(x => !x.bookId)).toBe(true)
  })
})

describe('parseWritingMethods', () => {
  it('空/坏数据回落到默认池，不让手法库凭空消失', () => {
    expect(parseWritingMethods('').length).toBe(DEFAULT_WRITING_METHODS.length)
    expect(parseWritingMethods('不是 json').length).toBe(DEFAULT_WRITING_METHODS.length)
    expect(parseWritingMethods('{}').length).toBe(DEFAULT_WRITING_METHODS.length)
  })

  it('正常读回自定义池', () => {
    const raw = JSON.stringify([m({ id: 'a', name: '独门手法', content: '正文', enabled: false })])
    const list = parseWritingMethods(raw)
    expect(list).toHaveLength(1)
    expect(list[0].name).toBe('独门手法')
    expect(list[0].enabled).toBe(false)
  })

  it('丢弃缺名字或缺正文的条目', () => {
    const raw = JSON.stringify([m({ id: 'a', name: '', content: 'x' }), m({ id: 'b', name: 'y', content: '' }), m({ id: 'c', name: 'z', content: 'w' })])
    expect(parseWritingMethods(raw).map(x => x.name)).toEqual(['z'])
  })
})

describe('增删改', () => {
  it('新增手法进池且默认启用', () => {
    const list = addWritingMethod([], '拆书官提炼', '悬念前置：先抛结果再补过程')
    expect(list).toHaveLength(1)
    expect(list[0].enabled).toBe(true)
    expect(list[0].id).toBeTruthy()
  })

  it('新增可绑到具体书', () => {
    const list = addWritingMethod([], '本书专用', '内容', 'book-1')
    expect(list[0].bookId).toBe('book-1')
  })

  it('启停不删条目——停用只是不进 prompt，写法还留着', () => {
    const list = addWritingMethod([], 'a', 'c')
    const off = toggleWritingMethod(list, list[0].id, false)
    expect(off).toHaveLength(1)
    expect(off[0].enabled).toBe(false)
  })

  it('删除真的删掉', () => {
    const list = addWritingMethod([], 'a', 'c')
    expect(removeWritingMethod(list, list[0].id)).toHaveLength(0)
  })

  it('操作不存在的 id 不炸也不改动别人', () => {
    const list = addWritingMethod([], 'a', 'c')
    expect(toggleWritingMethod(list, 'nope', false)[0].enabled).toBe(true)
    expect(removeWritingMethod(list, 'nope')).toHaveLength(1)
  })
})

describe('formatMethodsForPrompt', () => {
  const pool: WritingMethod[] = [
    m({ id: '1', name: '全局甲', content: '甲内容' }),
    m({ id: '2', name: '停用乙', content: '乙内容', enabled: false }),
    m({ id: '3', name: '绑书丙', content: '丙内容', bookId: 'book-1' }),
    m({ id: '4', name: '绑别的书丁', content: '丁内容', bookId: 'book-2' })
  ]

  it('只出启用的', () => {
    const text = formatMethodsForPrompt(pool, 'book-1')
    expect(text).not.toContain('乙内容')
  })

  it('全局手法对任何书都出', () => {
    expect(formatMethodsForPrompt(pool, 'book-1')).toContain('甲内容')
    expect(formatMethodsForPrompt(pool, 'book-9')).toContain('甲内容')
  })

  it('绑书手法只对那本书出', () => {
    expect(formatMethodsForPrompt(pool, 'book-1')).toContain('丙内容')
    expect(formatMethodsForPrompt(pool, 'book-1')).not.toContain('丁内容')
  })

  it('没有可用手法时返回空串，不留孤零零的标题', () => {
    expect(formatMethodsForPrompt([], 'book-1')).toBe('')
    expect(formatMethodsForPrompt([m({ enabled: false })], 'book-1')).toBe('')
  })

  it('默认池渲染出来必须与原硬编码块同样带那四条', () => {
    const text = formatMethodsForPrompt(DEFAULT_WRITING_METHODS, null)
    for (const kw of ['钩子', '反转', '情绪', '对白']) expect(text).toContain(kw)
  })
})
