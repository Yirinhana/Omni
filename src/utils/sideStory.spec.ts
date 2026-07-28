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

import { buildSideStoryConstraints } from './sideStory'

describe('buildSideStoryConstraints', () => {
  it('补白：正文全部事实锁死', () => {
    const c = buildSideStoryConstraints('fill')
    expect(c).toContain('不得与正文任何既成事实冲突')
    expect(c).toContain('人物生死')
    expect(c).toContain('只能补正文没写的')
  })

  it('if 线：分歧点之前锁死，分歧之后必须付代价', () => {
    const c = buildSideStoryConstraints('ifline', { divergeSegmentId: 'B6' })
    expect(c).toContain('B6')
    expect(c).toContain('一字不改')
    expect(c).toContain('代价')
  })

  it('if 线的约束**不得**包含"全书事实不可动"——那会把分歧本身判成违规', () => {
    const c = buildSideStoryConstraints('ifline', { divergeSegmentId: 'B6' })
    expect(c).not.toContain('不得与正文任何既成事实冲突')
  })

  it('补白的约束不提分歧点（它没有分歧点）', () => {
    const c = buildSideStoryConstraints('fill')
    expect(c).not.toContain('分歧')
  })

  it('两种形态都锁死谜底与世界规则（变的是选择与结局，不是世界怎么运转）', () => {
    for (const kind of ['fill', 'ifline'] as const) {
      expect(buildSideStoryConstraints(kind, { divergeSegmentId: 'B6' })).toContain('世界的运行规则')
    }
  })

  it('if 线缺 divergeSegmentId 时用"最后一段"兜底，不产出空洞的 undefined', () => {
    const c = buildSideStoryConstraints('ifline')
    expect(c).not.toContain('undefined')
    expect(c).toContain('最后一段')
  })
})
