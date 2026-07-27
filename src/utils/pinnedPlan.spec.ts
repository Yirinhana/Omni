import { describe, it, expect } from 'vitest'
import { pickPinnedPlan, type PlanCarrier } from './pinnedPlan'

/**
 * 公子要的是"像 todo list 一样固定在对话框上面"。
 *
 * 原来的固定面板只在工作单**活跃**时钉着，她一收单就消失——而她办完就收单，
 * 于是公子几乎看不到它，看到的都是会滚走的内联卡。
 *
 * 改成钉住**最近一张**工作单（不管办没办完），办完了也留着，
 * 直到她立新单顶替。这样它才真的是常驻清单。
 */
describe('pickPinnedPlan', () => {
  const msg = (id: string, plan?: PlanCarrier['plan']): PlanCarrier => ({ id, plan })
  const plan = (goal: string, state: 'active' | 'done' | 'closed' | 'abandoned' = 'active') => ({
    goal, state, steps: [{ text: '一', status: 'done' as const }, { text: '二', status: 'pending' as const }]
  })

  it('钉住最近一张工作单', () => {
    const picked = pickPinnedPlan([msg('a', plan('旧单')), msg('b'), msg('c', plan('新单'))])
    expect(picked?.plan.goal).toBe('新单')
    expect(picked?.messageId).toBe('c')
  })

  it('单子办完了也照样钉着（这正是原来丢失的行为）', () => {
    const picked = pickPinnedPlan([msg('a', plan('已办妥的单', 'done'))])
    expect(picked?.plan.goal).toBe('已办妥的单')
    expect(picked?.plan.state).toBe('done')
  })

  it('搁下的单也留着——公子要看得见她把什么搁下了', () => {
    expect(pickPinnedPlan([msg('a', plan('搁下的单', 'abandoned'))])?.plan.state).toBe('abandoned')
  })

  it('一张单都没有就不钉', () => {
    expect(pickPinnedPlan([msg('a'), msg('b')])).toBeNull()
    expect(pickPinnedPlan([])).toBeNull()
  })

  it('返回消息 id，好让内联那张同款卡不重复渲染', () => {
    const picked = pickPinnedPlan([msg('x', plan('单'))])
    expect(picked?.messageId).toBe('x')
  })
})
