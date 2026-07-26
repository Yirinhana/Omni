import { describe, it, expect } from 'vitest'
import { analyzeSentenceRhythm, checkSentenceRhythm, CORPUS_LONG_RATIO_MIN, CORPUS_SHORT_RATIO_MAX } from './sentenceRhythm'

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
