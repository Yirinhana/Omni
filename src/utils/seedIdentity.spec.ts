import { describe, it, expect } from 'vitest'
import { normalizeSeedText, isSameSeed } from './seedIdentity'

/**
 * 重复落种：砚秋会把旧指令重放（历史里那条"开书"永远像是还没办），于是一句话说三遍
 * 就落三次种。现有幂等只在"卡还挂着 + seedSentence 逐字相同"时生效，两个漏洞：
 *
 * ① 她是模型，复述时会换措辞/标点——逐字比对一漏就出第二张卡（公子看到的"两次工单"）；
 * ② 书已经开跑后 pendingSeed 是空的，重放直接绕过幂等。G8 期3 之后这更危险：
 *    以前顶多多张卡，现在会真开出第二本书。
 *
 * 判定按"归一化后的一句话故事"——标点空白不算差异，措辞真变了才算换书。
 */
describe('normalizeSeedText', () => {
  it('抹掉空白与中英标点', () => {
    expect(normalizeSeedText('废土猎人陈炬，吞下兽核！'))
      .toBe(normalizeSeedText('废土猎人陈炬 吞下兽核'))
  })

  it('全角半角标点等价', () => {
    expect(normalizeSeedText('番茄无敌流（爽文）')).toBe(normalizeSeedText('番茄无敌流(爽文)'))
  })

  it('英文大小写不算差异', () => {
    expect(normalizeSeedText('CP无')).toBe(normalizeSeedText('cp无'))
  })

  it('实词变了就不是同一句', () => {
    expect(normalizeSeedText('猎人陈炬')).not.toBe(normalizeSeedText('猎人陈石'))
  })
})

describe('isSameSeed', () => {
  it('只是标点/空白差异 → 同一颗种子', () => {
    expect(isSameSeed(
      { seedSentence: '废土猎人陈炬绝境吞下兽核，第一章即反杀。' },
      { seedSentence: '废土猎人陈炬绝境吞下兽核 第一章即反杀' }
    )).toBe(true)
  })

  it('故事真的换了 → 不是同一颗', () => {
    expect(isSameSeed(
      { seedSentence: '废土猎人吞下兽核' },
      { seedSentence: '修仙少年捡到剑灵' }
    )).toBe(false)
  })

  it('空句子不冒充相同（缺种子不是"已落过"）', () => {
    expect(isSameSeed({ seedSentence: '' }, { seedSentence: '' })).toBe(false)
    expect(isSameSeed({ seedSentence: '  ，。 ' }, { seedSentence: '' })).toBe(false)
  })

  it('任一侧缺失也不算相同', () => {
    expect(isSameSeed(null, { seedSentence: '废土猎人' })).toBe(false)
    expect(isSameSeed({ seedSentence: '废土猎人' }, undefined)).toBe(false)
  })

  it('章数/风格不同但故事同 → 仍是同一颗（那是改参数，不是开新书）', () => {
    const short = { seedSentence: '废土猎人吞下兽核', targetChapters: 15 }
    const long = { seedSentence: '废土猎人吞下兽核', targetChapters: 400 }
    expect(isSameSeed(short, long)).toBe(true)
  })
})
