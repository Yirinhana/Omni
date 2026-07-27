import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { checkPlotLines } from './plotLines'

/**
 * 拿 v54 两本真书的 canon 当回归夹具。
 *
 * 修复前：plotLineClean 两本都是 0，15 项违规里 14 项是误报——
 * 校验器要求引用与原文逐字相等，模型却会自行增删括号注释（两个方向都出现过）。
 * 闸恒为 0 就等于失效：真缺陷和噪音分不开。
 *
 * 修复后应当只剩下**真**违规：《时间裂隙》确有一条终局条件没有暗线事件服务
 * （5 条条件里 servesCondition 只覆盖了 4 条），《义肢核心》应当归零。
 *
 * 真书状态文件不在仓库里；机器上没有就跳过，不让缺文件把测试搞红。
 */
const ROOT = 'D:/Omni-Factory/novgen-parallel-v54/books'

function loadCanon(match: string): { canon: any } | null {
  if (!fs.existsSync(ROOT)) return null
  for (const dir of fs.readdirSync(ROOT)) {
    const f = `${ROOT}/${dir}/auto_novel_state.json`
    if (!fs.existsSync(f)) continue
    const st = JSON.parse(fs.readFileSync(f, 'utf8'))
    const title = st.outline?.title || st.seed?.title || ''
    if (title.includes(match)) return { canon: st.canon }
  }
  return null
}

describe('checkPlotLines 对 v54 真书（括号注释误报回归）', () => {
  it('《义肢核心》4 项"终局条件无暗线服务"全是模型删注释造成的误报 → 应归零', () => {
    const book = loadCanon('义肢核心')
    if (!book?.canon) return
    const violations = checkPlotLines(book.canon)
    const falsePositives = violations.filter(v => v.includes('servesCondition 闭环断裂'))
    expect(falsePositives).toEqual([])
  })

  it('《时间裂隙》10 项谜题引用误报清掉，但真断裂那条要留着', () => {
    const book = loadCanon('时间裂隙')
    if (!book?.canon) return
    const violations = checkPlotLines(book.canon)
    // 模型多加注释造成的"匹配不到 question 原文"应当清零
    expect(violations.filter(v => v.includes('匹配不到 mysteries'))).toEqual([])
    expect(violations.filter(v => v.includes('没有伏笔计划服务'))).toEqual([])
    // 真违规：老钟楼那条终局条件确实没有任何暗线事件声明服务它
    expect(violations.some(v => v.includes('没有暗线事件服务'))).toBe(true)
  })
})
