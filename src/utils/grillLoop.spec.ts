import { describe, expect, it, vi } from 'vitest'
import {
  buildRepairSummary,
  parseGrillAssessment,
  runGrillLoop,
  type GrillAssessment
} from './grillLoop'

const clean = (): GrillAssessment => ({ ok: true, valid: true, issues: [] })
const flawed = (severity = '高'): GrillAssessment => ({
  ok: false,
  valid: true,
  issues: [{ severity, branch: '动机树', where: '主角卡', problem: '目标无法推出结局', fix: '补齐因果桥' }]
})

describe('parseGrillAssessment', () => {
  it('拒绝把解析失败当成零问题', () => {
    expect(parseGrillAssessment(null)).toMatchObject({ valid: false, ok: false })
    expect(parseGrillAssessment({ ok: false, issues: [] })).toMatchObject({ valid: false, ok: false })
  })

  it('清理并保留可执行发现项', () => {
    const result = parseGrillAssessment({ ok: false, issues: [{ severity: '高', problem: '  动机\n断裂  ', fix: '补桥' }] })
    expect(result).toEqual({
      ok: false,
      valid: true,
      issues: [{ severity: '高', branch: undefined, where: undefined, problem: '动机 断裂', fix: '补桥' }]
    })
  })
})

describe('runGrillLoop', () => {
  it('按 critic -> builder -> critic 收敛，并记录修订说明', async () => {
    const critic = vi.fn()
      .mockResolvedValueOnce(flawed())
      .mockResolvedValueOnce(clean())
    const repair = vi.fn(async (artifact: string) => `${artifact}-已修`)

    const result = await runGrillLoop({ initial: '首稿', maxRounds: 3, critic, repair })

    expect(result.artifact).toBe('首稿-已修')
    expect(result.converged).toBe(true)
    expect(result.rounds).toHaveLength(2)
    expect(result.rounds[0].repairSummary).toContain('目标无法推出结局')
    expect(repair).toHaveBeenCalledTimes(1)
  })

  it('canon 三轮后仍有高危时如实返回未闭环', async () => {
    const result = await runGrillLoop({
      initial: { revision: 0 },
      maxRounds: 3,
      critic: async () => flawed(),
      repair: async artifact => ({ revision: artifact.revision + 1 })
    })

    expect(result.converged).toBe(false)
    expect(result.exhausted).toBe(true)
    expect(result.rounds).toHaveLength(3)
    expect(result.repairs).toBe(2)
    expect(result.artifact.revision).toBe(2)
    expect(result.unresolvedHighCount).toBe(1)
  })

  it('质疑调用失败时重试同一工件，不让构建者盲修', async () => {
    const critic = vi.fn()
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(clean())
    const repair = vi.fn(async (artifact: string) => artifact)

    const result = await runGrillLoop({ initial: '首稿', maxRounds: 2, critic, repair })

    expect(result.converged).toBe(true)
    expect(result.rounds[0].assessment.valid).toBe(false)
    expect(repair).not.toHaveBeenCalled()
  })

  it('质疑连续失败会形成高危执行项', async () => {
    const result = await runGrillLoop({
      initial: '首稿',
      maxRounds: 2,
      critic: async () => { throw new Error('bad gateway') },
      repair: async artifact => artifact
    })

    expect(result.stopReason).toBe('critic-failed')
    expect(result.unresolvedHighCount).toBe(1)
    expect(result.unresolvedIssues[0].problem).toContain('bad gateway')
  })

  it('构建者修订失败时保留首稿和原发现项', async () => {
    const result = await runGrillLoop({
      initial: '首稿',
      maxRounds: 3,
      critic: async () => flawed(),
      repair: async () => { throw new Error('输出截断') }
    })

    expect(result.artifact).toBe('首稿')
    expect(result.stopReason).toBe('repair-failed')
    expect(result.unresolvedHighCount).toBe(2)
    expect(result.unresolvedIssues.some(issue => issue.problem.includes('输出截断'))).toBe(true)
  })
})

describe('buildRepairSummary', () => {
  it('包含轮次、定位、问题与建议', () => {
    expect(buildRepairSummary(2, flawed().issues)).toContain('第 2 轮')
    expect(buildRepairSummary(2, flawed().issues)).toContain('[动机树 / 主角卡]')
    expect(buildRepairSummary(2, flawed().issues)).toContain('补齐因果桥')
  })
})
