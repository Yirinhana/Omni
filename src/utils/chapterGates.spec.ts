import { describe, it, expect } from 'vitest'
import { checkBeatWordDeviation, checkInfoDensity, checkChapterHook } from './chapterGates'

/**
 * G7.6 期3 余项：三个确定性程序闸。都只红标不杀书（与 checkChapterPace 同族）。
 * 定死"程序能判的才程序判"：判不了的（这段是不是设定说明）用可验证的代理指标，
 * 宁可漏报也不误伤——误伤会让作者不再信任红标。
 */

describe('checkBeatWordDeviation', () => {
  const beats = (...words: number[]) => words.map(w => ({ emotion: '压抑', function: '铺垫', estWords: w }))

  it('实际字数与 beat 预估之和接近时不报', () => {
    expect(checkBeatWordDeviation(beats(500, 500, 500), 1450)).toEqual([])
  })

  it('实际远短于预估要报（章节缩水）', () => {
    const w = checkBeatWordDeviation(beats(800, 800, 800), 900)
    expect(w).toHaveLength(1)
    expect(w[0]).toContain('2400')
    expect(w[0]).toContain('900')
  })

  it('实际远长于预估也要报（注水）', () => {
    expect(checkBeatWordDeviation(beats(500, 500), 2600)).toHaveLength(1)
  })

  it('偏差刚好在容差内不报', () => {
    // 容差 50%：预估 1000 时 500-1500 都算落地
    expect(checkBeatWordDeviation(beats(1000), 1500)).toEqual([])
    expect(checkBeatWordDeviation(beats(1000), 500)).toEqual([])
  })

  it('没有 beats 或预估为 0 时不报（没有基准就不判）', () => {
    expect(checkBeatWordDeviation([], 2000)).toEqual([])
    expect(checkBeatWordDeviation(beats(0, 0), 2000)).toEqual([])
  })
})

describe('checkInfoDensity', () => {
  const long = (n: number) => '这个世界的规则是这样运转的'.repeat(n)

  it('长段设定说明要报', () => {
    const body = '他走进门。\n' + long(20) + '\n然后他坐下了。'
    const w = checkInfoDensity(body)
    expect(w).toHaveLength(1)
    expect(w[0]).toContain('设定说明')
  })

  it('带对白的长段不算设定说明（那是场景不是讲解）', () => {
    const body = '「你可知这世上的规矩？」他问，' + long(20) + '「所以你明白了吗？」'
    expect(checkInfoDensity(body)).toEqual([])
  })

  it('带疑问/感叹的长段也放过（有情绪起伏就不是干讲解）', () => {
    expect(checkInfoDensity(long(20) + '你说这可能吗？')).toEqual([])
  })

  it('短段不报', () => {
    expect(checkInfoDensity('世界的规则是这样的。他点点头。')).toEqual([])
  })

  it('多段超标各报一条', () => {
    expect(checkInfoDensity(long(20) + '\n' + long(20))).toHaveLength(2)
  })
})

describe('checkChapterHook', () => {
  it('对白收尾算有钩', () => {
    expect(checkChapterHook('他沉默良久。\n「明日子时，城门见。」')).toEqual([])
  })

  it('悬念收尾算有钩', () => {
    expect(checkChapterHook('他推开门。\n门后站着的，是本该死了三年的人。')).toEqual([])
  })

  it('问号收尾算有钩', () => {
    expect(checkChapterHook('他忽然想起一件事。\n那封信，究竟是谁送来的？')).toEqual([])
  })

  it('平铺直叙收尾要报', () => {
    expect(checkChapterHook('他回到家。\n吃过饭后，他洗了个澡，然后安稳地睡了过去。')).toHaveLength(1)
  })

  it('省略号收尾算有钩', () => {
    expect(checkChapterHook('他张了张嘴。\n那个名字，他终究没能说出口……')).toEqual([])
  })

  /**
   * v53 实测：章结构闸 15/15 章全触发，ch15 的证据是「---」——
   * 史官偶尔用分隔符行收尾（项目允许每章 1 处用于视角切换），
   * 闸就拿这行分隔符当章末段落判"无钩"。一个每章必响的闸是噪音不是信号。
   */
  it('末尾的分隔符行不算章末段落（v53：15/15 误报的根因）', () => {
    expect(checkChapterHook('他张了张嘴。\n那个名字，他终究没能说出口……\n---')).toEqual([])
    expect(checkChapterHook('他推开门。\n门后站着的，是本该死了三年的人。\n***')).toEqual([])
  })

  it('分隔符之前确实平铺直叙的，照报不误', () => {
    expect(checkChapterHook('他回到家。\n吃过饭后，他洗了个澡，然后安稳地睡了过去。\n---')).toHaveLength(1)
  })

  it('整章只有分隔符时不报（没内容就没法判）', () => {
    expect(checkChapterHook('---')).toEqual([])
  })

  it('空正文不报（没内容就没法判）', () => {
    expect(checkChapterHook('')).toEqual([])
    expect(checkChapterHook('   \n  ')).toEqual([])
  })
})
