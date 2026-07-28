import { describe, it, expect } from 'vitest'
import { coerceSideStoryCandidates } from './sideStory'

describe('coerceSideStoryCandidates', () => {
  const good = {
    candidates: [
      { name: '老铁的工牌', premise: '十年前他从程野父亲尸体上取下工牌', hook: '他选择了沉默', readerFeel: '心疼' },
      { name: '锈姬的三年', premise: '信仰崩塌后她怎么活下来', hook: '她把神像熔了打成工具', readerFeel: '唏嘘' },
      { name: '五年后的机械城', premise: '齿轮停转那一分钟城里人在想什么', hook: '没人记得程野的名字', readerFeel: '怅然' }
    ],
    recommended: 1
  }

  it('三个候选加推荐下标，原样收下', () => {
    const r = coerceSideStoryCandidates(good)
    expect(r?.candidates).toHaveLength(3)
    expect(r?.recommended).toBe(1)
    expect(r?.candidates[0].name).toBe('老铁的工牌')
  })

  it('多给的候选截到 3 个（模型爱多写）', () => {
    const four = { ...good, candidates: [...good.candidates, { name: '四', premise: 'p', hook: 'h', readerFeel: 'f' }] }
    expect(coerceSideStoryCandidates(four)?.candidates).toHaveLength(3)
  })

  it('不足 3 个 → null，让调用方重试而不是凑数', () => {
    expect(coerceSideStoryCandidates({ candidates: good.candidates.slice(0, 2), recommended: 0 })).toBeNull()
  })

  it('缺 name 或 premise 的候选算废，整份判 null', () => {
    const bad = { ...good, candidates: [{ ...good.candidates[0], name: '' }, good.candidates[1], good.candidates[2]] }
    expect(coerceSideStoryCandidates(bad)).toBeNull()
  })

  it('推荐下标越界 → 落回 0，不因为一个数字废掉整份候选', () => {
    expect(coerceSideStoryCandidates({ ...good, recommended: 7 })?.recommended).toBe(0)
    expect(coerceSideStoryCandidates({ ...good, recommended: -1 })?.recommended).toBe(0)
  })

  it('结构完全不对 → null', () => {
    expect(coerceSideStoryCandidates(null)).toBeNull()
    expect(coerceSideStoryCandidates('这不是 JSON')).toBeNull()
    expect(coerceSideStoryCandidates({ candidates: '不是数组' })).toBeNull()
  })

  it('hook / readerFeel 缺失可容忍（它们是锦上添花，不是主键）', () => {
    const thin = {
      candidates: good.candidates.map(c => ({ name: c.name, premise: c.premise })),
      recommended: 0
    }
    const r = coerceSideStoryCandidates(thin)
    expect(r?.candidates).toHaveLength(3)
    expect(r?.candidates[0].hook).toBe('')
  })
})
