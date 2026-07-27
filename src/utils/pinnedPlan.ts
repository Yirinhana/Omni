// 常驻工作单：钉在对话框上方那张。
//
// 原来的固定面板只在工作单**活跃**时钉着（activePlan 非空），她一收单就消失——
// 而她办完就收单，于是公子几乎看不到它，看到的都是会滚走的内联卡。
//
// 改成钉住**最近一张**工作单，不管办没办完；办妥/搁下也留着，直到她立新单顶替。
// 这样它才真的是一份常驻清单，而不是转瞬即逝的提示。
//
// 从消息流里取而不是另存一份状态：切会话、重载存档都自动跟着走，不会有第二份真相。

export interface PlanSnapshot {
  goal: string
  steps: ReadonlyArray<{ text: string; status: 'pending' | 'done' }>
  state: 'active' | 'done' | 'closed' | 'abandoned'
}

export interface PlanCarrier {
  id: string
  plan?: PlanSnapshot
}

export interface PinnedPlan {
  /** 承载它的消息 id：内联那张同款卡据此跳过，别把同一张单显示两遍 */
  messageId: string
  plan: PlanSnapshot
}

export function pickPinnedPlan(messages: readonly PlanCarrier[]): PinnedPlan | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m?.plan) return { messageId: m.id, plan: m.plan }
  }
  return null
}
