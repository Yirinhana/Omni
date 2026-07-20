import { describe, it, expect } from 'vitest'
import { createPlan, advancePlan, pendingSteps, formatPlanForPrompt, validatePlanArgs, PLAN_STEP_MAX } from './agentPlan'

const GOAL = '把开书前的题材调研做完'

describe('validatePlanArgs', () => {
  it('空 steps = 收单，goal 可省', () => {
    expect(validatePlanArgs(undefined, [])).toBeNull()
  })

  it('steps 不是数组要拒', () => {
    expect(validatePlanArgs(GOAL, '三步')).toMatch(/steps/)
    expect(validatePlanArgs(GOAL, undefined)).toMatch(/steps/)
  })

  it('立单必须有 goal', () => {
    expect(validatePlanArgs(undefined, ['搜一下题材'])).toMatch(/goal/)
    expect(validatePlanArgs('  ', ['搜一下题材'])).toMatch(/goal/)
  })

  it('步数超上限要拒', () => {
    const steps = Array.from({ length: PLAN_STEP_MAX + 1 }, (_, i) => `第${i + 1}步`)
    expect(validatePlanArgs(GOAL, steps)).toMatch(/最多/)
  })

  it('空步骤/超长步骤要拒', () => {
    expect(validatePlanArgs(GOAL, ['搜题材', '  '])).toMatch(/非空/)
    expect(validatePlanArgs(GOAL, ['x'.repeat(61)])).toMatch(/太长/)
  })

  it('合法立单通过', () => {
    expect(validatePlanArgs(GOAL, ['搜题材', '读两篇', '给建议'])).toBeNull()
  })
})

describe('createPlan', () => {
  it('立单后全部步骤 pending，goal/步骤去空白', () => {
    const p = createPlan('  调研  ', [' 搜题材 ', '读两篇'])
    expect(p.goal).toBe('调研')
    expect(p.steps).toEqual([
      { text: '搜题材', status: 'pending' },
      { text: '读两篇', status: 'pending' }
    ])
  })
})

describe('advancePlan', () => {
  it('每次只勾第一个未办步骤', () => {
    const p = createPlan(GOAL, ['一', '二', '三'])
    const p1 = advancePlan(p)!
    expect(p1.steps.map(s => s.status)).toEqual(['done', 'pending', 'pending'])
    const p2 = advancePlan(p1)!
    expect(p2.steps.map(s => s.status)).toEqual(['done', 'done', 'pending'])
  })

  it('全部办妥返回 null（调用方清单）', () => {
    let p: ReturnType<typeof createPlan> | null = createPlan(GOAL, ['一', '二'])
    p = advancePlan(p)
    expect(p).not.toBeNull()
    p = advancePlan(p!)
    expect(p).toBeNull()
  })

  it('已经没有待办步骤时返回 null', () => {
    const done = { ...createPlan(GOAL, ['一']), steps: [{ text: '一', status: 'done' as const }] }
    expect(advancePlan(done)).toBeNull()
  })
})

describe('pendingSteps / formatPlanForPrompt', () => {
  it('pendingSteps 只列未办', () => {
    const p = advancePlan(createPlan(GOAL, ['一', '二']))!
    expect(pendingSteps(p).map(s => s.text)).toEqual(['二'])
  })

  it('prompt 块包含目标与三个状态标记', () => {
    const p = advancePlan(createPlan(GOAL, ['一', '二', '三']))!
    const text = formatPlanForPrompt(p)
    expect(text).toContain(GOAL)
    expect(text).toContain('【已办】一')
    expect(text).toContain('【进行中】二')
    expect(text).toContain('【待办】三')
  })
})
