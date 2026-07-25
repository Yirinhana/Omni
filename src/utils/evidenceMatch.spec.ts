import { describe, expect, it } from 'vitest'
import { evidenceInText, evidenceSkeleton } from './evidenceMatch'

describe('evidenceMatch', () => {
  const chapter = '陈炬握紧刀柄。\n「装备。」\n一把匕首出现在他手里，刀刃泛着冷光。'

  it('跨段/跨标点引证可采信（骨架相同）', () => {
    expect(evidenceInText('装备。一把匕首出现在他手里', chapter)).toBe(true)
  })

  it('审计员用斜杠拼接的引证可采信（真机 v42）', () => {
    expect(evidenceInText('装备。/一把匕首出现在他手里', chapter)).toBe(true)
  })

  it('编造的人名/事件照样拒', () => {
    expect(evidenceInText('黑雀一枪打穿了陈炬的胸口', chapter)).toBe(false)
  })

  it('空证据拒', () => {
    expect(evidenceInText('', chapter)).toBe(false)
    expect(evidenceSkeleton('，。！？')).toBe('')
  })
})
