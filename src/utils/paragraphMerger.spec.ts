import { describe, it, expect } from 'vitest'
import { mergeFragmentedParagraphs, fragmentationStats, capEmDashes } from './paragraphMerger'

describe('paragraphMerger', () => {
  it('空行分隔的连续碎段被合并（v31b 真实形态）', () => {
    const input = '他靠在墙上。\n\n掏出令牌。\n\n月光下兽纹泛着光。\n\n这绝不是巧合。'
    const out = mergeFragmentedParagraphs(input, 12, 40)
    expect(out).not.toContain('\n\n掏出令牌')
    expect(fragmentationStats(out, 12).fragParas).toBeLessThan(fragmentationStats(input, 12).fragParas)
  })
  it('对白行与长段一律不动', () => {
    const input = '他说了很长的一段话用来描述当前发生的事情的来龙去脉。\n\n"别催。"\n\n他骂了一句。'
    const out = mergeFragmentedParagraphs(input, 12, 40)
    expect(out).toContain('"别催。"')
    expect(out).toContain('来龙去脉。')
  })
  it('孤立碎段不硬并（前后非碎段时保留）', () => {
    const input = '这是一段超过十二个字的长叙述段落内容。\n\n短句。\n\n又是一段超过十二个字的长叙述段落内容。'
    const out = mergeFragmentedParagraphs(input, 12, 40)
    expect(out).toContain('短句。')
  })
  it('达标即停，不无限合并', () => {
    const input = Array.from({ length: 10 }, (_, i) => `碎${i}。`).join('\n\n')
    const out = mergeFragmentedParagraphs(input, 12, 20)
    expect(out.length).toBeLessThan(input.length)
  })
})

describe('capEmDashes', () => {
  it('每章只留前 2 处，多余降级', () => {
    const input = '他抬手——一刀。她冷笑——转身。他追上去——拦住。她回头——哭了。'
    const r = capEmDashes(input, 2)
    expect(r.capped).toBe(2)
    expect((r.text.match(/——/g) || []).length).toBe(2)
  })
  it('不超过上限不动', () => {
    const r = capEmDashes('他抬手——一刀。', 2)
    expect(r.capped).toBe(0)
    expect(r.text).toBe('他抬手——一刀。')
  })


  it('句尾破折号降级为省略号（真机 v44：逗号结尾段标点错用）', () => {
    const nl = String.fromCharCode(10)
    const { text, capped } = capEmDashes(['甲——', '乙——', '丙——', '丁——'].join(nl))
    expect(capped).toBe(2)
    expect(text).toBe(['甲——', '乙——', '丙…', '丁…'].join(nl))
    // 句中仍然换逗号
    expect(capEmDashes(['甲——', '乙——', '丙——后面还有话', '丁——结尾没了——'].join(nl)).text).toContain('丙，后面还有话')
  })})
