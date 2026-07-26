// 权限模式切换的确定性规则（G14）。
//
// bug ①：竞技场停靠（awaiting-arena-choice）漏进 auto 放行清单——切完全访问时
//        既不停靠也不自动选向，书直接卡死。
// bug ②：切 auto 时把三个停靠开关清成 false，切回 step 却不恢复——公子"先全自动跑一段、
//        再切回逐步审批"之后，卷间与逐章停靠静默丢失，再也不停车。
// 修法是同一个：切 auto 前把闸门原值备份进状态，切回非 auto 时按备份恢复。

export type ApprovalMode = 'step' | 'auto' | 'discuss'

export interface ApprovalGates {
  reviewCanon: boolean
  volumeReview: boolean
  chapterReview: boolean
  /** 章纲展开后停靠（G14 第三项：让"只出章纲不写正文"成为可能） */
  chapterOutlineReview: boolean
}

const GATES_OFF: ApprovalGates = { reviewCanon: false, volumeReview: false, chapterReview: false, chapterOutlineReview: false }

export interface ApprovalModeSwitch {
  from: ApprovalMode
  to: ApprovalMode
  gates: ApprovalGates
  /** 上次进 auto 前备份的闸门原值 */
  savedGates: ApprovalGates | undefined
}

export interface ApprovalModePlan {
  gates: ApprovalGates
  savedGates: ApprovalGates | undefined
}

/**
 * 切换权限模式时闸门怎么变。
 * - 进 auto：备份现值（已在 auto 则沿用旧备份，不能把清零后的 false 当原值），三闸清零
 * - 出 auto 到 step：按备份恢复并清空备份
 * - discuss：闸门语义不变（它只锁工具，不冻结管线）；备份原样带着，之后回 step 仍能恢复
 */
export function planApprovalModeSwitch(s: ApprovalModeSwitch): ApprovalModePlan {
  if (s.to === 'auto') {
    return {
      gates: { ...GATES_OFF },
      savedGates: s.from === 'auto' ? s.savedGates : { ...s.gates }
    }
  }
  if (s.to === 'step' && s.savedGates) {
    return { gates: { ...s.savedGates }, savedGates: undefined }
  }
  return { gates: { ...s.gates }, savedGates: s.savedGates }
}

export type AutoReleaseAction = 'resume' | 'approveCanon' | 'approveVolume' | 'chooseArena'

/** 切到完全访问时，当前停靠相位该用哪个动作放行；非停靠相位返回 null。 */
export function resolveAutoReleaseAction(phase: string): AutoReleaseAction | null {
  switch (phase) {
    case 'awaiting-arena-choice': return 'chooseArena'
    case 'awaiting-canon-review': return 'approveCanon'
    case 'awaiting-volume-review': return 'approveVolume'
    case 'awaiting-agent-step':
    case 'awaiting-bible-review':
    case 'awaiting-outline-review':
    case 'awaiting-chapter-review':
    case 'awaiting-chapter-outline-review':
      return 'resume'
    default: return null
  }
}
