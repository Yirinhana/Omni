// 规则级 ask 的单次确认语义。
//
// 2026-07-28 静态审计 P1 第二条：点「确认执行」之后动作根本没执行。
// `__confirm_tool__` 走 runToolAndLog → executeAction → **又一次** resolveDecision()
// → 又得到 ask → 再挂起、再返回一组没人渲染的 options。用户以为办了，其实没办；
// 而工具卡的 status:'ok' 是硬编码在不抛错的路径上，于是还显示成「妥」。
//
// 修的关键是：确认要能**只旁路这一次**，而且只旁路被确认的那一个动作——
// 不是把规则整体关掉，也不能让一次确认长期有效。

import { resolveDecision, type PermissionDecision, type PermissionRule } from './permissionRules'

/** 确认放太久就作废：她可能早已在办别的事，此时执行等于偷袭 */
const CONFIRM_TTL_MS = 10 * 60 * 1000

export interface PendingConfirm {
  action: { name: string; args?: Record<string, unknown> }
  /** 挂起时的对话轮次：公子再发一条指令就换轮，旧确认随之作废 */
  turnId: number
  at: number
}

/**
 * 带确认旁路的权限判定。
 *
 * confirmed=true 只把 **ask** 降为 allow；deny 是禁令不是待确认，
 * 任何确认都不该把它打开。
 */
export function resolvePermissionGate(input: {
  rules: readonly PermissionRule[] | undefined
  toolName: string
  confirmed: boolean
}): PermissionDecision {
  const decision = resolveDecision(input.rules, input.toolName)
  if (decision === 'ask' && input.confirmed) return 'allow'
  return decision
}

/** 挂起的确认是否已失效（换轮 / 超时 / 压根没有）。 */
export function isConfirmStale(
  pending: PendingConfirm | null,
  ctx: { turnId: number; now: number }
): boolean {
  if (!pending) return true
  if (pending.turnId !== ctx.turnId) return true
  return ctx.now - pending.at > CONFIRM_TTL_MS
}
