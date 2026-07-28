import { describe, it, expect } from 'vitest'
import { resolveDarkLineAnchor } from './darkLineAnchor'

/**
 * v55 实测：伏笔计划把兑现点写成了**暗线 id**——payoffAt="D2"、"D5"。
 * 校验器只认明线段 id，于是报「匹配不到任何明线段 id」——这句话没法行动：
 * 作者看不出是"写错了 id"还是"这条伏笔本身有问题"。
 *
 * 而暗线事件自己写着它与哪一段明线交汇（intersections[].withSegment），
 * 所以 D-id 能**按数据**映射回明线段，不用猜。映射之后真相才露出来：
 *   F3 plantAt=B3，payoffAt=D2 → D2 交汇于 B2 → 兑现早于埋设，时序倒置。
 * 这才是能修的诊断。
 *
 * 只做映射，不替模型改数据——映射不出来就如实说映射不出来。
 */
describe('resolveDarkLineAnchor', () => {
  const dark = [
    { id: 'D2', intersections: [{ withSegment: 'B2' }] },
    { id: 'D5', intersections: [{ withSegment: 'B5' }, { withSegment: 'B6' }] },
    { id: 'D9', intersections: [] }
  ]

  it('把暗线 id 映射回它交汇的明线段', () => {
    expect(resolveDarkLineAnchor('D2', dark)).toBe('B2')
  })

  it('多个交汇点取**最后**一个（兑现应落在最晚露头处）', () => {
    expect(resolveDarkLineAnchor('D5', dark)).toBe('B6')
  })

  it('没有交汇点的暗线映射不出来 → null，不瞎猜', () => {
    expect(resolveDarkLineAnchor('D9', dark)).toBeNull()
  })

  it('不存在的暗线 id → null', () => {
    expect(resolveDarkLineAnchor('D7', dark)).toBeNull()
  })

  it('本来就是明线 id 的原样返回 null（不该走这条路）', () => {
    expect(resolveDarkLineAnchor('B3', dark)).toBeNull()
  })

  it('空值不炸', () => {
    expect(resolveDarkLineAnchor('', dark)).toBeNull()
    expect(resolveDarkLineAnchor('D2', [])).toBeNull()
  })
})
