import { describe, it, expect } from 'vitest'
import { repairStrayCloserInJson } from './jsonStrayCloser'

/**
 * v52 实测：canon 核心层两次都挂在同一处——模型多吐了一个 `}`，把卡片对象提前关掉，
 * 然后继续写该对象的字段，于是 `,"secret":"..."` 落进了 cards 数组里：
 *
 *   ..."fear":"公会公开分裂"},"secret":"他们知道…"
 *                          ↑ 这个花括号是多余的
 *
 * 现有三层修复（控制字符 / 括号配平 / 未转义引号）都不管"流中多余闭括号"——
 * 括号配平只在末尾补缺，不会删中间多出来的。这一层专治它。
 *
 * 判据是结构性的、不猜内容：**当前容器是数组，却紧接着出现 `"键":`** ——
 * 数组元素不可能带冒号，所以前面那个闭括号一定是多余的。
 */

describe('repairStrayCloserInJson', () => {
  it('删掉把对象提前关掉的多余花括号', () => {
    const broken = '{"cards":[{"name":"甲","fear":"怕黑"},"secret":"藏了事"}]}'
    const fixed = repairStrayCloserInJson(broken)
    const parsed = JSON.parse(fixed)
    expect(parsed.cards[0].name).toBe('甲')
    expect(parsed.cards[0].secret).toBe('藏了事')
  })

  it('v52 原样场景：字段块被重复吐出', () => {
    const broken = '{"cards":[{"name":"甲","want":"权力","fear":"分裂"},"secret":"隐瞒","arc":"第二卷被灭口"}]}'
    const parsed = JSON.parse(repairStrayCloserInJson(broken))
    expect(parsed.cards[0].arc).toBe('第二卷被灭口')
  })

  it('本来就合法的 JSON 一个字都不动', () => {
    const good = '{"cards":[{"name":"甲"},{"name":"乙"}],"n":1}'
    expect(repairStrayCloserInJson(good)).toBe(good)
  })

  it('数组里正常的字符串元素不受影响', () => {
    const good = '{"tags":["甲","乙"],"cards":[{"name":"丙"}]}'
    expect(repairStrayCloserInJson(good)).toBe(good)
  })

  it('字符串内部出现的花括号与冒号不参与判定', () => {
    const good = '{"cards":[{"note":"格式如 {\\"a\\": 1}"}]}'
    const fixed = repairStrayCloserInJson(good)
    expect(JSON.parse(fixed).cards[0].note).toContain('{')
  })

  it('多处多余闭括号都能修', () => {
    const broken = '{"a":[{"x":"1"},"y":"2"}],"b":[{"p":"3"},"q":"4"}]}'
    const parsed = JSON.parse(repairStrayCloserInJson(broken))
    expect(parsed.a[0].y).toBe('2')
    expect(parsed.b[0].q).toBe('4')
  })

  it('修不了的原样返回，不制造更坏的结果', () => {
    const garbage = '这不是 JSON'
    expect(repairStrayCloserInJson(garbage)).toBe(garbage)
  })

  it('空串不炸', () => {
    expect(repairStrayCloserInJson('')).toBe('')
  })
})
