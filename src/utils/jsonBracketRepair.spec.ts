import { describe, expect, it } from 'vitest'
import { repairUnmatchedBracketsInJson } from './jsonBracketRepair'

describe('repairUnmatchedBracketsInJson', () => {
  it('v40 病：对象该收 } 的地方写成 }] → 丢弃多发括号', () => {
    const sick = '{"attributes":{"信息垄断":"掌控价格","情报网":"第一时间获知"}],"personality":"隐忍"}'
    expect(JSON.parse(repairUnmatchedBracketsInJson(sick))).toEqual({
      attributes: { 信息垄断: '掌控价格', 情报网: '第一时间获知' },
      personality: '隐忍'
    })
  })

  it('暗线层病：mask 对象后多发 ] → 修复后可解析', () => {
    const sick = '{"mask":{"readerSees":"戴面具","readerBlind":"疤的来历"}],"revealBy":"2"}'
    expect(JSON.parse(repairUnmatchedBracketsInJson(sick))).toEqual({
      mask: { readerSees: '戴面具', readerBlind: '疤的来历' },
      revealBy: '2'
    })
  })

  it('合法 JSON 原样通过（幂等）', () => {
    const good = '{"a":[1,{"b":"x]y"}],"c":[]}'
    expect(repairUnmatchedBracketsInJson(good)).toBe(good)
    expect(JSON.parse(repairUnmatchedBracketsInJson(good))).toEqual({ a: [1, { b: 'x]y' }], c: [] })
  })

  it('字符串里的括号不参与配对', () => {
    const tricky = '{"note":"括号 }] 在字符串里"}'
    expect(repairUnmatchedBracketsInJson(tricky)).toBe(tricky)
  })

  it('中间夹了另一类未闭合括号 → 先补到匹配（{ 配 [ 的情形）', () => {
    const sick = '{"a":[1,2}'
    expect(JSON.parse(repairUnmatchedBracketsInJson(sick))).toEqual({ a: [1, 2] })
  })

  it('尾部未闭合 → 补全', () => {
    expect(JSON.parse(repairUnmatchedBracketsInJson('{"a":[1'))).toEqual({ a: [1] })
  })
})
