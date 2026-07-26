import { describe, expect, it } from 'vitest'
import { checkParagraphStyle, fixParagraphStyle, EM_DASH_KEEP } from './paragraphStyle'

describe('fixParagraphStyle', () => {
  it('多句号叙述段在每个句号处拆成独立段', () => {
    const { fixed, splitParagraphs, extraParagraphs } = fixParagraphStyle('陈炬握紧刀柄。他盯着隧道的黑处。风从废墟灌进来。')
    expect(fixed).toBe('陈炬握紧刀柄。\n他盯着隧道的黑处。\n风从废墟灌进来。')
    expect(splitParagraphs).toBe(1)
    expect(extraParagraphs).toBe(2)
  })

  it('单句号段原样保留', () => {
    const body = '陈炬握紧刀柄。\n风从废墟灌进来。'
    expect(fixParagraphStyle(body).fixed).toBe(body)
  })

  it('对白行不拆（对白段天然多句）', () => {
    const body = '「你敢。」陈望笑了。「东西在我手上。」'
    expect(fixParagraphStyle(body).fixed).toBe(body)
  })

  it('嵌引语的叙述行不拆（防止把引语劈开）', () => {
    const body = '他想起炉老那句「核不认医疗」。心里发沉。'
    expect(fixParagraphStyle(body).fixed).toBe(body)
  })

  it('破折号保留前 2 处，超出的换成逗号', () => {
    const body = '他愣住——刀落了。\n她转身——风起了。\n他抬头——天亮了。\n他低头——核碎了。'
    const { fixed, dashesRemoved } = fixParagraphStyle(body)
    expect(dashesRemoved).toBe(2)
    expect((fixed.match(/——/g) || []).length).toBe(EM_DASH_KEEP)
    expect(fixed).toContain('他抬头，天亮了')
  })

  it('独立分隔符行只留第一处，其余整行删除（真机 v42：58 处/15 章）', () => {
    const body = '甲段。\n---\n乙段。\n---\n丙段。\n———\n丁段。'
    const { fixed, separatorLinesRemoved } = fixParagraphStyle(body)
    expect(separatorLinesRemoved).toBe(2)
    expect(fixed).toBe('甲段。\n---\n乙段。\n丙段。\n丁段。')
  })

  it('保留的分隔符行不被破折号限量逗号化', () => {
    const body = '甲段。\n————\n乙段——丙段——丁段——戊段。'
    const { fixed } = fixParagraphStyle(body)
    expect(fixed).toContain('————')
  })

  it('句尾破折号降级为省略号而非逗号（真机 v44：13 处逗号结尾段）', () => {
    const body = ['甲——', '乙——', '丙——', '丁——'].join(String.fromCharCode(10))
    const { fixed } = fixParagraphStyle(body)
    expect(fixed).toBe(['甲——', '乙——', '丙…', '丁…'].join(String.fromCharCode(10)))
  })

  it('幂等：校正后的文本再过一遍不再变化', () => {
    const body = '陈炬握紧刀柄。他盯着黑处。\n「走。」他说。\n他愣住——刀落了。'
    const once = fixParagraphStyle(body).fixed
    expect(fixParagraphStyle(once).fixed).toBe(once)
  })

  it('空文本安全返回', () => {
    expect(fixParagraphStyle('').fixed).toBe('')
  })
})

describe('checkParagraphStyle', () => {
  it('多句号段与破折号超限都报', () => {
    const warnings = checkParagraphStyle('甲说了话。乙动了手。\n他愣住——刀落。她转身——风起。他抬头——天亮。')
    expect(warnings.some(w => w.includes('多个句号'))).toBe(true)
    expect(warnings.some(w => w.includes('破折号 3 处'))).toBe(true)
  })

  it('报独立分隔符行超限', () => {
    const warnings = checkParagraphStyle('甲段。\n---\n乙段。\n---\n丙段。')
    expect(warnings.some(w => w.includes('独立分隔符行 2 处'))).toBe(true)
  })

  it('合格文本零警告', () => {
    expect(checkParagraphStyle('陈炬握紧刀柄。\n「走。」他说。')).toEqual([])
  })
})
