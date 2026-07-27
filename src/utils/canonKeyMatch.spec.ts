import { describe, it, expect } from 'vitest'
import { normalizeCanonKey, matchesCanonKey } from './canonKeyMatch'

/**
 * v54 双书实测：plotLineClean 两本都是 0，15 项违规里 **14 项是误报**——
 * 校验器要求引用与原文逐字相等，而模型会自行增删括号注释，两个方向都出现过：
 *
 *   伏笔 servesMystery：「…为何而死？（锚定者暗示沈砚本身就是被选定的稳定锚点）」
 *   谜题 question：      「…为何而死？」                        ← 模型多加了注释
 *
 *   终局条件：           「林砚必须将义肢核心进化至完整形态（第1-5章逐步铺垫）」
 *   暗线 servesCondition：「林砚必须将义肢核心进化至完整形态」   ← 模型删了注释
 *
 * 一个书写习惯放大成 14 项违规，闸恒为 0 就等于失效——真缺陷和噪音分不开了。
 * 这与章末钩闸 15/15 全触发是同一条教训：**每次都响的闸是噪音，不是信号**。
 *
 * 归一化只抹"注释性括号与标点空白"，不做前缀/模糊匹配——
 * 宁可漏报也不能把两个不同的条件判成同一个。
 */
describe('normalizeCanonKey', () => {
  it('抹掉括号注释（全角）', () => {
    expect(normalizeCanonKey('林砚必须将义肢核心进化至完整形态（第1-5章逐步铺垫）'))
      .toBe(normalizeCanonKey('林砚必须将义肢核心进化至完整形态'))
  })

  it('抹掉括号注释（半角）', () => {
    expect(normalizeCanonKey('核心锁眼在钟楼(地下三层)'))
      .toBe(normalizeCanonKey('核心锁眼在钟楼'))
  })

  it('句中的括号也抹（模型爱在中间插注）', () => {
    expect(normalizeCanonKey('沈砚（三年前已死）必须抵达裂隙'))
      .toBe(normalizeCanonKey('沈砚必须抵达裂隙'))
  })

  it('标点与空白不算差异', () => {
    expect(normalizeCanonKey('沈砚三年前遭遇了什么？为何而死？'))
      .toBe(normalizeCanonKey('沈砚三年前遭遇了什么 为何而死'))
  })

  it('实词不同就不是同一条', () => {
    expect(normalizeCanonKey('林砚必须接下终极悬赏'))
      .not.toBe(normalizeCanonKey('林砚必须拒绝终极悬赏'))
  })
})

describe('matchesCanonKey', () => {
  it('v54 真实数据：多了注释也算命中', () => {
    expect(matchesCanonKey(
      '沈砚三年前在老钟楼究竟遭遇了什么？为何而死？（锚定者暗示沈砚本身就是被选定的稳定锚点）',
      '沈砚三年前在老钟楼究竟遭遇了什么？为何而死？'
    )).toBe(true)
  })

  it('v54 真实数据：删了注释也算命中', () => {
    expect(matchesCanonKey(
      '林砚必须将义肢核心进化至完整形态',
      '林砚必须将义肢核心进化至完整形态（第1-5章逐步铺垫）'
    )).toBe(true)
  })

  it('两个不同的终局条件不许判成同一个（宁可漏报也不能误合）', () => {
    expect(matchesCanonKey(
      '林砚必须接下终极悬赏（第5章被逼接受）',
      '林砚必须面对并战胜深渊之主（第6章终极猎杀）'
    )).toBe(false)
  })

  it('前缀相同但后面不同的，不算命中', () => {
    expect(matchesCanonKey('林砚必须将义肢核心进化至完整形态', '林砚必须将义肢核心进化至完整形态并交给行会')).toBe(false)
  })

  it('空串不冒充命中', () => {
    expect(matchesCanonKey('', '')).toBe(false)
    expect(matchesCanonKey('（仅注释）', '林砚必须接下悬赏')).toBe(false)
  })
})
