import { describe, expect, it } from 'vitest'
import { checkEmotionFlatlines } from './emotionPacing'

/** 拼一段没有任何情绪词/标点/对白的纯说明文。 */
function exposition(len: number): string {
  const unit = '世界观设定说明：此地位于大陆东侧，物产以矿石为主，商路沿河道分布，城中设有行会与学堂。'
  return unit.repeat(Math.ceil(len / unit.length)).slice(0, len)
}

describe('checkEmotionFlatlines', () => {
  it('连续 1000 字纯说明文 → 触发红线', () => {
    const violations = checkEmotionFlatlines(exposition(1000))
    expect(violations.length).toBeGreaterThanOrEqual(1)
    expect(violations[0]).toContain('无情绪转折')
  })

  it('正常小说段落（对白+情绪词+感叹号）→ 不触发', () => {
    const novel = [
      '「你敢！」陈望拍案而起，胸口剧烈起伏。',
      '沈照只是冷笑，慢条斯理地把钥匙抛了抛：「东西在我手上，你急什么？」',
      exposition(400),
      '陈望气得浑身发抖，一把掀翻了桌子？不，他忍住了。',
      exposition(400),
      '「好，好得很。」他咬着牙，一字一顿。'
    ].join('\n')
    expect(checkEmotionFlatlines(novel)).toEqual([])
  })

  it('不足 800 字的短文不触发', () => {
    expect(checkEmotionFlatlines(exposition(500))).toEqual([])
  })

  it('空文不触发', () => {
    expect(checkEmotionFlatlines('')).toEqual([])
  })

  it('平地超过 800 字后出现情绪信号，只报一段', () => {
    const text = exposition(900) + '\n「住手！」他怒吼。\n' + exposition(300)
    const violations = checkEmotionFlatlines(text)
    expect(violations).toHaveLength(1)
  })
})
