import { describe, it, expect } from 'vitest'
import { planApprovalModeSwitch, resolveAutoReleaseAction, type ApprovalGates } from './approvalMode'

/**
 * G14：权限模式切换的两个真 bug。
 * ① 竞技场停靠（awaiting-arena-choice）漏进 auto 放行清单 → 切完全访问时书卡死。
 * ② step→auto→step 往返后三个停靠开关被永久清 false 不恢复 → 卷间/逐章停靠静默丢失。
 */

const allOn: ApprovalGates = { reviewCanon: true, volumeReview: true, chapterReview: true, chapterOutlineReview: true }
const allOff: ApprovalGates = { reviewCanon: false, volumeReview: false, chapterReview: false, chapterOutlineReview: false }

describe('planApprovalModeSwitch', () => {
  it('切完全访问：三闸清零，原值先备份', () => {
    const r = planApprovalModeSwitch({ from: 'step', to: 'auto', gates: allOn, savedGates: undefined })
    expect(r.gates).toEqual(allOff)
    expect(r.savedGates).toEqual(allOn)
  })

  it('切回逐步审批：按备份恢复', () => {
    const r = planApprovalModeSwitch({ from: 'auto', to: 'step', gates: allOff, savedGates: allOn })
    expect(r.gates).toEqual(allOn)
    expect(r.savedGates).toBeUndefined()
  })

  it('往返一圈后停靠开关回到原样（这是 bug ② 的回归线）', () => {
    const gates: ApprovalGates = { reviewCanon: true, volumeReview: true, chapterReview: false, chapterOutlineReview: true }
    const toAuto = planApprovalModeSwitch({ from: 'step', to: 'auto', gates, savedGates: undefined })
    const backToStep = planApprovalModeSwitch({ from: 'auto', to: 'step', gates: toAuto.gates, savedGates: toAuto.savedGates })
    expect(backToStep.gates).toEqual(gates)
  })

  it('原本全关的书往返后不会凭空开启停靠', () => {
    const toAuto = planApprovalModeSwitch({ from: 'step', to: 'auto', gates: allOff, savedGates: undefined })
    const back = planApprovalModeSwitch({ from: 'auto', to: 'step', gates: toAuto.gates, savedGates: toAuto.savedGates })
    expect(back.gates).toEqual(allOff)
  })

  it('已在 auto 时重复切 auto，不把清零后的 false 覆盖成新备份', () => {
    const r = planApprovalModeSwitch({ from: 'auto', to: 'auto', gates: allOff, savedGates: allOn })
    expect(r.savedGates).toEqual(allOn)
    expect(r.gates).toEqual(allOff)
  })

  it('切只读讨论：闸门原样不动（discuss 只锁工具，不改停靠语义）', () => {
    const r = planApprovalModeSwitch({ from: 'step', to: 'discuss', gates: allOn, savedGates: undefined })
    expect(r.gates).toEqual(allOn)
    expect(r.savedGates).toBeUndefined()
  })

  it('从 discuss 切回 step 且没有备份时，闸门保持现状', () => {
    const r = planApprovalModeSwitch({ from: 'discuss', to: 'step', gates: allOn, savedGates: undefined })
    expect(r.gates).toEqual(allOn)
  })

  it('auto 中途经 discuss 再回 step 仍能恢复备份', () => {
    const viaDiscuss = planApprovalModeSwitch({ from: 'auto', to: 'discuss', gates: allOff, savedGates: allOn })
    expect(viaDiscuss.savedGates).toEqual(allOn)
    const back = planApprovalModeSwitch({ from: 'discuss', to: 'step', gates: viaDiscuss.gates, savedGates: viaDiscuss.savedGates })
    expect(back.gates).toEqual(allOn)
  })
})

describe('resolveAutoReleaseAction', () => {
  it('竞技场停靠 → 按推荐选定方向（这是 bug ① 的回归线）', () => {
    expect(resolveAutoReleaseAction('awaiting-arena-choice')).toBe('chooseArena')
  })

  it('砚秋驾驶闸 → 续跑', () => {
    expect(resolveAutoReleaseAction('awaiting-agent-step')).toBe('resume')
  })

  it('故事圣经停靠 → 放行 canon', () => {
    expect(resolveAutoReleaseAction('awaiting-canon-review')).toBe('approveCanon')
  })

  it('卷间停靠 → 放行卷', () => {
    expect(resolveAutoReleaseAction('awaiting-volume-review')).toBe('approveVolume')
  })

  it('圣经/大纲/章节停靠 → 续跑', () => {
    expect(resolveAutoReleaseAction('awaiting-bible-review')).toBe('resume')
    expect(resolveAutoReleaseAction('awaiting-outline-review')).toBe('resume')
    expect(resolveAutoReleaseAction('awaiting-chapter-review')).toBe('resume')
  })

  it('章纲停靠 → 续跑（G14 第三项）', () => {
    expect(resolveAutoReleaseAction('awaiting-chapter-outline-review')).toBe('resume')
  })

  it('正在写作时无需放行', () => {
    expect(resolveAutoReleaseAction('writing-chapters')).toBeNull()
  })
})
