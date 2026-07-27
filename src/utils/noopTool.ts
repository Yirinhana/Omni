// 无操作工具的如实回话。
//
// v54 双书并发实测：她连调三次 set_approval_mode（模式本来就是完全访问），
// 自旋熔断在她落种之前就把她停了，整条开书链断在这里。
//
// 根因不在熔断（熔断做得对），在于**无操作的工具返回了成功**——
// "已切换为完全访问"读起来像有进展，她就以为这一步没生效、再调一次。
// 与"重复落种"是同一类病：状态没变的调用必须如实说"本来就是"，并把她推回正事。

const MODE_LABEL: Record<string, string> = {
  auto: '完全访问',
  step: '逐步审批',
  discuss: '只读讨论'
}

/** 审批模式没变时的回话：说清是无操作，并把她推回正事。 */
export function describeNoopModeSwitch(mode: string): string {
  const label = MODE_LABEL[mode] || '当前模式'
  return `审批模式本来就是${label}，这一步无需再切——接着办正事（该落种就落种、该推进就推进），别在切模式上打转。`
}
