import { describe, it, expect } from 'vitest'
import {
  createViewpoint, applicableViewpoints, formatViewpointsForPrompt, consumeChapterViewpoints,
  type Viewpoint
} from './viewpoints'

function vp(text: string, scope: Viewpoint['scope'], volumeIndex?: number, active = true): Viewpoint {
  return { ...createViewpoint(text, scope, volumeIndex), active }
}

describe('createViewpoint', () => {
  it('生成含 id/时间戳的观点', () => {
    const v = createViewpoint('主角别太圣母', 'global')
    expect(v.text).toBe('主角别太圣母')
    expect(v.scope).toBe('global')
    expect(v.active).toBe(true)
    expect(v.id).toBeTruthy()
  })
})

describe('applicableViewpoints', () => {
  const list = [
    vp('全局：反派动机要高级', 'global'),
    vp('本卷更压抑', 'volume', 1),
    vp('别的卷的观点', 'volume', 3),
    vp('这章爽点直接', 'chapter'),
    vp('已消耗的', 'chapter', undefined, false)
  ]
  it('写章：全局 + 当前卷 + 章级（不含已消耗/别卷）', () => {
    const got = applicableViewpoints(list, 1, false)
    expect(got.map(v => v.text)).toEqual(['全局：反派动机要高级', '本卷更压抑', '这章爽点直接'])
  })
  it('规划（卷展开）：全局 + 当前卷，不含章级', () => {
    const got = applicableViewpoints(list, 3, true)
    expect(got.map(v => v.text)).toEqual(['全局：反派动机要高级', '别的卷的观点'])
  })
})

describe('formatViewpointsForPrompt', () => {
  it('格式化为软约束块，硬设定优先', () => {
    const t = formatViewpointsForPrompt([vp('主角别太圣母', 'global')])
    expect(t).toContain('主角别太圣母')
    expect(t).toContain('作者插话')
    expect(t).toContain('硬设定')
  })
  it('空列表返回空串', () => {
    expect(formatViewpointsForPrompt([])).toBe('')
  })
})

describe('consumeChapterViewpoints', () => {
  it('章级观点用一次即熄灭，其余不动', () => {
    const list = [vp('章级', 'chapter'), vp('全局', 'global')]
    const next = consumeChapterViewpoints(list)
    expect(next.find(v => v.text === '章级')!.active).toBe(false)
    expect(next.find(v => v.text === '全局')!.active).toBe(true)
    expect(list.find(v => v.text === '章级')!.active).toBe(true)   // 不可变
  })
})
