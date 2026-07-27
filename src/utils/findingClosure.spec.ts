import { describe, it, expect } from 'vitest'
import { sameFinding, countPersistingFindings, computeClosure } from './findingClosure'

/**
 * 拷问闭环率一直算错。原公式：
 *
 *   closureRate = (首轮发现数 − unresolvedTotal) / 首轮发现数
 *
 * 而 unresolvedTotal 是**末轮**的发现数——那多半是拷问官对**修订稿**提的**新**问题，
 * 不是首轮那些没改掉的。分子在拿橘子减苹果。
 *
 * v54 实测：canon 首轮 8、末轮 7，报出闭环率 9.1%；但末轮那 7 条全是针对改后稿的
 * 新批评（「灰烬的情感弧在终局断掉」之类），首轮那 8 条多半已经改掉。
 * 反过来 v53 的 [14,11,0] 末轮恰好为 0 → 报 100%。
 * **这个指标只在拷问官碰巧最后一轮无话可说时才好看**——对开放式批评者，那是运气。
 *
 * 正确算法要按"问题身份"配对：首轮的某条，在末轮还在不在。
 * 批评者会换措辞，所以按归一化后的字符二元组重合度判同，不做逐字比对。
 */
describe('sameFinding', () => {
  it('换了措辞但说的是同一件事 → 同一条', () => {
    expect(sameFinding(
      '灰烬在B6林砚独自进入深渊时完全缺席，这个角色的情感弧在终局断掉了',
      '灰烬的情感弧在终局断掉：B6 林砚进入深渊时他完全缺席，没有任何后续动作'
    )).toBe(true)
  })

  it('说的是两件事 → 不同条', () => {
    expect(sameFinding(
      '灰烬的情感弧在终局断掉，B6 完全缺席',
      '深渊之主是失败的前任容器这一揭露没有被场景化利用'
    )).toBe(false)
  })

  it('标点空白不算差异', () => {
    expect(sameFinding('林砚的觉醒被压在两段对话之间', '林砚的觉醒，被压在两段对话之间。')).toBe(true)
  })

  it('只是碰巧共用几个人名不算同一条', () => {
    expect(sameFinding(
      '林砚在B2就已经自我怀疑，暗线却继续瞒着读者',
      '林砚成为废土之主，但故事从未建立这意味着什么的预期'
    )).toBe(false)
  })

  it('空文本不冒充命中', () => {
    expect(sameFinding('', '')).toBe(false)
    expect(sameFinding('林砚的觉醒', '')).toBe(false)
  })
})

describe('countPersistingFindings', () => {
  it('数出首轮里还赖着不走的那些', () => {
    const first = ['甲问题：老周的行为逻辑断档', '乙问题：林织只有功能性交流', '丙问题：怀表退货后去哪了']
    const last = ['老周的行为逻辑存在断档，性格不支持这个举动', '全新的问题：分裂体的可见性没说清']
    expect(countPersistingFindings(first, last)).toBe(1)
  })

  it('末轮全是新问题 → 首轮一条都不算残留', () => {
    expect(countPersistingFindings(['甲问题：老周逻辑断档'], ['乙问题：读者不知道残党在做什么'])).toBe(0)
  })

  it('末轮为空 → 零残留', () => {
    expect(countPersistingFindings(['甲', '乙'], [])).toBe(0)
  })

  it('同一条末轮问题不重复消耗（两条首轮别都记到它头上）', () => {
    const first = ['老周的行为逻辑断档', '老周的行为逻辑断档']
    const last = ['老周的行为逻辑存在断档']
    expect(countPersistingFindings(first, last)).toBe(1)
  })
})

describe('computeClosure', () => {
  it('v54 场景：首轮 8 条全改掉、末轮 7 条全是新问题 → 闭环 100%，不是 9%', () => {
    const first = Array.from({ length: 8 }, (_, i) => `首轮问题${i}：某处铺垫不足编号${i}`)
    const last = Array.from({ length: 7 }, (_, i) => `新问题${i}：改后稿的另一处硬伤编号${i}`)
    const r = computeClosure(first, last)
    expect(r.closed).toBe(8)
    expect(r.closureRate).toBe(1)
    expect(r.residual).toBe(7)
  })

  it('首轮问题原封不动留到末轮 → 闭环 0%', () => {
    const first = ['老周的行为逻辑断档，性格不支持', '林织只有功能性交流']
    const r = computeClosure(first, [...first])
    expect(r.closureRate).toBe(0)
  })

  it('一半改掉 → 50%', () => {
    const first = ['老周的行为逻辑断档，性格不支持这个举动', '林织的交流全是功能性的，读者记不住她']
    const last = ['老周的行为逻辑仍然断档，性格不支持这个举动']
    expect(computeClosure(first, last).closureRate).toBe(0.5)
  })

  it('首轮就没问题 → 闭环率是 1（没什么可闭的）', () => {
    expect(computeClosure([], []).closureRate).toBe(1)
  })

  it('末轮残留数照实报出来——它是"还欠着多少"，与闭环率是两件事', () => {
    const r = computeClosure(['甲问题一二三四五'], ['乙问题六七八九十', '丙问题十一十二'])
    expect(r.closureRate).toBe(1)
    expect(r.residual).toBe(2)
  })
})
