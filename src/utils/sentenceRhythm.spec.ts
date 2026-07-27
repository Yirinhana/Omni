import { describe, it, expect } from 'vitest'
import { analyzeSentenceRhythm, checkSentenceRhythm, needsRhythmRework, buildRhythmDirective, rhythmScore, CORPUS_LONG_RATIO_MIN, CORPUS_SHORT_RATIO_MAX } from './sentenceRhythm'

/**
 * A1-5 文风模式层。v46 文风指纹：句长中位 15 vs 语料目标 22-23。
 *
 * 关键认知（实测两本共 5 万句语料）：主人的句长是**双峰分布**——
 *   中位 22-23 ｜ ≤15 字占 38% ｜ **>40 字占 22-25%** ｜ P75=38-41 ｜ P90=53-56
 * 模型只产出了短句那一半（v46 长句比仅 7.75%）。所以问题不是"要写长"，
 * 而是**缺了长复句这一半**——长句正是叙述密度与信息量的载体。
 *
 * prompt 规则没牙齿就学 canonGuard 程序化：这里给长句缺口一个确定性红标。
 */

const short = (n: number) => Array.from({ length: n }, () => '他点头。').join('')
/** 20-30 字的中段句：真实文本的主体，不是纯长短二元 */
const mid = (n: number) => Array.from({ length: n }, () => '他把刀横在身前，缓缓退到墙角站定，眼睛一刻没离开门口。').join('')
const long = (n: number) => Array.from({ length: n }, () =>
  '他推开那扇锈死的铁门，里面堆着半人高的杂物，空气里浮着一层陈年的灰，像是几十年没人来过。').join('')

describe('analyzeSentenceRhythm', () => {
  it('算出句数、中位、长短句占比', () => {
    const r = analyzeSentenceRhythm(short(10) + long(10))
    expect(r.sentenceCount).toBeGreaterThan(15)
    expect(r.shortRatio).toBeGreaterThan(0)
    expect(r.longRatio).toBeGreaterThan(0)
  })

  it('空文本不炸', () => {
    const r = analyzeSentenceRhythm('')
    expect(r.sentenceCount).toBe(0)
    expect(r.longRatio).toBe(0)
    expect(r.median).toBe(0)
  })

  it('全短句时长句比为 0', () => {
    expect(analyzeSentenceRhythm(short(20)).longRatio).toBe(0)
  })
})

describe('checkSentenceRhythm', () => {
  it('长句严重缺失要红标（v46 的 7.75% 就是这个形态）', () => {
    const w = checkSentenceRhythm(short(40))
    expect(w.length).toBeGreaterThanOrEqual(1)
    expect(w.join('')).toContain('长句')
  })

  it('长短兼备的稿子不报', () => {
    // 照语料实测配比：短句约四成、长句约两成、其余中段句
    const w = checkSentenceRhythm(short(10) + mid(9) + long(6))
    expect(w).toEqual([])
  })

  it('通篇长句、短句过少也要报（另一个方向的失衡）', () => {
    const w = checkSentenceRhythm(long(30))
    expect(w.join('')).toContain('短句')
  })

  it('句子太少时不判——样本不足下结论是误伤', () => {
    expect(checkSentenceRhythm('他点头。他离开。')).toEqual([])
  })

  it('容差带取自语料实测，不是拍脑袋', () => {
    // 语料：长句 22-25%、短句 38%；红线放宽到 15% / 55% 只抓明显失衡
    expect(CORPUS_LONG_RATIO_MIN).toBeLessThan(0.22)
    expect(CORPUS_SHORT_RATIO_MAX).toBeGreaterThan(0.38)
  })
})

/**
 * v49 实测：prompt 层改动（清毒行 + 加语料范本）完全无效——句长中位反而 14→10、
 * 长句比 9.6%→5.3%。这印证了项目早有的教训「prompt 层约束对字数无效」。
 * 闸测得准（每章都准确报出 3-6%），但只红标不返工，所以改不动。
 * 返工判定必须比红标线更严：红标是提示，返工是花钱，只在真的塌了才触发。
 */
describe('needsRhythmRework', () => {
  const short = (n: number) => Array.from({ length: n }, () => '他点头。').join('')
  const mid = (n: number) => Array.from({ length: n }, () => '他把刀横在身前，缓缓退到墙角站定，眼睛一刻没离开门口。').join('')
  const long = (n: number) => Array.from({ length: n }, () =>
    '他推开那扇锈死的铁门，里面堆着半人高的杂物，空气里浮着一层陈年的灰，像是几十年没人来过。').join('')

  it('长句严重塌陷且短句泛滥时才返工（v49 的 5.3%/61.2% 就是这形态）', () => {
    expect(needsRhythmRework(short(40))).toBe(true)
  })

  it('返工线与红标线对齐——红标报什么就返工什么（v50 教训）', () => {
    // v50 实测：稿子改到长句 10.9%/短句 52.3% 就不再触发返工，而红标仍在报，
    // 形成"测得出、不再改"的死区。现在两条线合一，不留死区。
    expect(needsRhythmRework(short(9) + mid(13) + long(3))).toBe(true)
  })

  it('配比健康时不返工', () => {
    expect(needsRhythmRework(short(10) + mid(9) + long(6))).toBe(false)
  })

  it('样本不足不返工', () => {
    expect(needsRhythmRework('他点头。他离开。')).toBe(false)
  })
})

describe('buildRhythmDirective', () => {
  it('把本章实测数字写进返工指令——模型要看见自己差多少', () => {
    const d = buildRhythmDirective(analyzeSentenceRhythm('他点头。'.repeat(40)))
    expect(d).toContain('%')
    expect(d).toContain('22')
    expect(d.length).toBeGreaterThan(60)
  })

  it('指令要讲怎么改，不是只说不合格', () => {
    const d = buildRhythmDirective(analyzeSentenceRhythm('他点头。'.repeat(40)))
    expect(d).toMatch(/逗号|复句|合/)
  })
})

/**
 * v51 实测的真 bug：返工把长句比从 7.1% 拉到 11.6%，**中位却从 14 跌到 11**，
 * 而采纳打分只看长句比，于是照收不误——稿子被改得更两极（更多超长句 + 更多碎句），
 * 而不是整体右移。中位是目标指标，不能不进打分。
 */
describe('rhythmScore', () => {
  const mk = (median: number, longRatio: number, shortRatio: number) =>
    ({ sentenceCount: 100, median, longRatio, shortRatio })

  it('越接近语料越低分（分越低越好）', () => {
    const good = rhythmScore(mk(22, 0.22, 0.38))
    const bad = rhythmScore(mk(11, 0.05, 0.70))
    expect(good).toBeLessThan(bad)
  })

  it('中位倒退时总分变差——即使长句比涨了（v51 回归线）', () => {
    const before = rhythmScore(mk(14, 0.071, 0.55))
    const after = rhythmScore(mk(11, 0.116, 0.60))
    expect(after).toBeGreaterThan(before)
  })

  it('中位与长句比同时改善才算真的更好', () => {
    const before = rhythmScore(mk(14, 0.071, 0.55))
    const after = rhythmScore(mk(18, 0.15, 0.45))
    expect(after).toBeLessThan(before)
  })

  it('完全达标时分数接近 0', () => {
    expect(rhythmScore(mk(22, 0.22, 0.38))).toBeLessThan(5)
  })

  it('短句泛滥要计入惩罚', () => {
    const normal = rhythmScore(mk(18, 0.15, 0.40))
    const flooded = rhythmScore(mk(18, 0.15, 0.75))
    expect(flooded).toBeGreaterThan(normal)
  })
})
