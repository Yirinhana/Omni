import { describe, it, expect } from 'vitest'
import { resolvePermissionGate, isConfirmStale, type PendingConfirm } from './toolConfirm'

/**
 * 规则级 ask 的单次确认语义是坏的（2026-07-28 静态审计 P1 第二条）。
 *
 * 点「确认执行」→ `__confirm_tool__` → `runToolAndLog(act)` → `executeAction(act)`
 * → **又一次** `resolveDecision()` → 又得到 ask → 再把工具挂起、返回一组没人渲染的
 * options。动作从头到尾**没执行过**，而工具卡的 `status: 'ok'` 是硬编码在不抛错的
 * 路径上，于是显示成「妥」。
 *
 * 两件事要分开修：
 * ① 确认要能**只旁路这一次**（而且只旁路被确认的那一个动作，不是把规则整体关掉）
 * ② ask / deny 不是成功，工具卡要如实标记
 */
describe('resolvePermissionGate', () => {
  const rules = [
    { tool: '*', decision: 'allow' as const },
    { tool: 'update_canon', decision: 'ask' as const },
    { tool: 'kb_push', decision: 'deny' as const }
  ]

  it('普通工具直接放行', () => {
    expect(resolvePermissionGate({ rules, toolName: 'read_chapter', confirmed: false })).toBe('allow')
  })

  it('ask 工具未确认时要请示', () => {
    expect(resolvePermissionGate({ rules, toolName: 'update_canon', confirmed: false })).toBe('ask')
  })

  it('★ ask 工具已确认 → 放行（原来这里又判成 ask，动作永远执行不了）', () => {
    expect(resolvePermissionGate({ rules, toolName: 'update_canon', confirmed: true })).toBe('allow')
  })

  it('deny 即便"已确认"也不许放行——deny 是禁令，不是待确认', () => {
    expect(resolvePermissionGate({ rules, toolName: 'kb_push', confirmed: true })).toBe('deny')
  })

  it('确认只旁路这一次，不改变规则本身', () => {
    resolvePermissionGate({ rules, toolName: 'update_canon', confirmed: true })
    expect(resolvePermissionGate({ rules, toolName: 'update_canon', confirmed: false })).toBe('ask')
  })
})

describe('isConfirmStale', () => {
  const pending = (over: Partial<PendingConfirm> = {}): PendingConfirm => ({
    action: { name: 'update_canon', args: { patch: 'x' } },
    turnId: 7,
    at: 1000,
    ...over
  })

  it('同一轮内的确认有效', () => {
    expect(isConfirmStale(pending(), { turnId: 7, now: 2000 })).toBe(false)
  })

  it('★ 公子转向后旧确认失效（又发了新指令，轮次已推进）', () => {
    expect(isConfirmStale(pending(), { turnId: 8, now: 2000 })).toBe(true)
  })

  it('放太久的确认失效（她可能早就在办别的事了）', () => {
    expect(isConfirmStale(pending({ at: 0 }), { turnId: 7, now: 11 * 60 * 1000 })).toBe(true)
  })

  it('刚好在时限内不算过期', () => {
    expect(isConfirmStale(pending({ at: 0 }), { turnId: 7, now: 9 * 60 * 1000 })).toBe(false)
  })

  it('没有挂起的确认 → 视为过期（点了个不存在的确认）', () => {
    expect(isConfirmStale(null, { turnId: 7, now: 2000 })).toBe(true)
  })
})
