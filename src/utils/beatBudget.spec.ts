import { describe, it, expect } from 'vitest'
import { normalizeBeatBudget } from './beatBudget'

/**
 * v53 实测：章字数 8/15 越界，末章 3906 对 2640 的上限。根因不在写作层，在章纲层——
 * 各拍 estWords 之和按卷是个常数，跟目标字数毫无关系：
 *   卷一 1500-2000（0.68-0.91x）｜卷二 **5000（2.27x）**｜卷三 3500（1.59x）
 * 而史官 prompt 逐拍印着"约 1250 字"，等于每章都被推着写长。
 *
 * 章纲 prompt 明写"各拍 estWords 之和≈本章目标字数"，模型照样不听——
 * 这正是本项目反复吃过的亏：**prompt 层约束字数无效**。按 canonGuard/fixParagraphStyle
 * 的老规矩，prompt 没牙齿就程序化。
 *
 * 按比例缩放而不是平均分配：模型对"哪一拍该重"的判断是有价值的，要保留。
 */
describe('normalizeBeatBudget', () => {
  const beats = (...words: number[]) => words.map((estWords, i) => ({ emotion: 'e' + i, function: 'f', estWords }))

  it('总和超标时按比例缩到目标（保留轻重分配）', () => {
    const out = normalizeBeatBudget(beats(1000, 2000, 1000, 1000), 2200)
    expect(out.reduce((s, b) => s + b.estWords, 0)).toBe(2200)
    // 原来第二拍占 2000/5000 = 40%，缩放后仍占 40%
    expect(out[1].estWords).toBe(880)
    expect(out[0].estWords).toBe(440)
  })

  it('v53 卷二实况：5000 → 2200', () => {
    const out = normalizeBeatBudget(beats(1250, 1250, 1250, 1250), 2200)
    expect(out.reduce((s, b) => s + b.estWords, 0)).toBe(2200)
    expect(out.every(b => b.estWords === 550)).toBe(true)
  })

  it('总和偏低也拉回目标（卷一 1500 → 2200，否则史官被推着写短）', () => {
    const out = normalizeBeatBudget(beats(400, 400, 400, 300), 2200)
    expect(out.reduce((s, b) => s + b.estWords, 0)).toBe(2200)
  })

  it('已经在容差内的不动（模型判断合理就别瞎改）', () => {
    const input = beats(600, 600, 500, 500)   // 和 2200，正好
    expect(normalizeBeatBudget(input, 2200)).toEqual(input)
    const near = beats(600, 600, 550, 550)    // 和 2300，偏 4.5%
    expect(normalizeBeatBudget(near, 2200)).toEqual(near)
  })

  it('四舍五入的零头补回去，和必须**精确**等于目标', () => {
    const out = normalizeBeatBudget(beats(1, 1, 1), 2200)
    expect(out.reduce((s, b) => s + b.estWords, 0)).toBe(2200)
  })

  it('模型没填 estWords 时平均分（没有轻重信息可保留）', () => {
    const out = normalizeBeatBudget(beats(0, 0, 0, 0), 2000)
    expect(out.map(b => b.estWords)).toEqual([500, 500, 500, 500])
  })

  it('没有拍就原样返回，不造数据', () => {
    expect(normalizeBeatBudget([], 2200)).toEqual([])
  })

  it('目标字数无效时不动（宁可不改也别把预算清零）', () => {
    const input = beats(1000, 1000)
    expect(normalizeBeatBudget(input, 0)).toEqual(input)
  })

  it('不碰 estWords 以外的字段', () => {
    const input = [{ emotion: '爽', function: '爽点', estWords: 5000, satisfactionType: '实力碾压' }]
    const out = normalizeBeatBudget(input, 2200)
    expect(out[0].emotion).toBe('爽')
    expect(out[0].satisfactionType).toBe('实力碾压')
    expect(out[0].estWords).toBe(2200)
  })
})
