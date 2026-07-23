import { describe, it, expect } from 'vitest'
import { findContrastFrames, stripContrastFrames } from './aiTell'

describe('stripContrastFrames', () => {
  it('拆段形：删「不是X。」段与段首系词', () => {
    const r = stripContrastFrames('灯芯烧得噼啪响。\n\n那不是普通的淬火纹。\n\n是字。\n\n他凑近了看。')
    expect(r.count).toBe(1)
    expect(r.text).toContain('字。')
    expect(r.text).not.toContain('是字。')
    expect(r.text).not.toContain('淬火纹')
    expect(r.text).toContain('灯芯')
    expect(r.text).toContain('凑近')
  })

  it('同段形：删"不是X，而是"，留后半句', () => {
    const r = stripContrastFrames('他不是不知道，而是不敢说。')
    expect(r.count).toBe(1)
    expect(r.text).toBe('他不敢说。')
  })

  it('同段省略“而”以及连排否定后的肯定落点也必须清除', () => {
    const first = '声音不是耳朵听见的，是从颈椎深处震出来的。'
    expect(findContrastFrames(first)).toEqual(['不是耳朵听见的，是从颈椎深处震出来的'])
    expect(stripContrastFrames(first)).toEqual({ text: '声音从颈椎深处震出来的。', count: 1 })

    const second = '不是迁出，不是死亡，是从档案里消失了。'
    expect(findContrastFrames(second)).toContain('不是迁出，不是死亡，是从档案里消失了')
    expect(stripContrastFrames(second)).toEqual({ text: '从档案里消失了。', count: 1 })
  })

  it('破折号变体同样检测并机械切除', () => {
    const text = '她母亲不是被动消失——而是主动选择。'
    expect(findContrastFrames(text)).toEqual(['不是被动消失——而是主动选择'])
    const r = stripContrastFrames(text)
    expect(r.count).toBe(1)
    expect(r.text).toBe('她母亲主动选择。')
  })

  it('同段拆句形：「不是A。而是B。」', () => {
    const r = stripContrastFrames('那不是故障。而是一页账。')
    expect(r.count).toBe(1)
    expect(r.text).toContain('一页账')
    expect(r.text).not.toContain('故障')
  })

  it('普通否定不误伤', () => {
    const t = '他不是铁匠。他一辈子没摸过锤子。'
    const r = stripContrastFrames(t)
    expect(r.count).toBe(0)
    expect(r.text).toBe(t)
  })

  it('连排否定不动（归 prompt/返修管）', () => {
    const t = '不是蛇，也不是龙。'
    const r = stripContrastFrames(t)
    expect(r.count).toBe(0)
    expect(r.text).toBe(t)
  })

  it('多余空段收拢', () => {
    const r = stripContrastFrames('甲。\n\n\n\n乙。')
    expect(r.text).toBe('甲。\n\n乙。')
  })
})
