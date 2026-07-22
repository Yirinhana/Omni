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
      issues: [{ severity: '高', branch: undefined, where: undefined, problem: '动机 断裂', fix: '补桥' }],
      authorDecisions: []
    })
  })

  it('只接收四类根本取舍，并过滤平台调性与结构不完整项', () => {
    const result = parseGrillAssessment({
      ok: true,
      issues: [],
      authorDecisions: [
        {
          category: 'major-branch',
          question: '主角是否公开师门罪证？',
          options: [
            { label: '公开', tradeoff: '失去庇护但完成价值观转变' },
            { label: '隐瞒', tradeoff: '保住关系但削弱结局代价' }
          ],
          recommendedOption: '公开',
          reason: '当前工件已经按公开路线收束'
        },
        {
          category: 'major-branch',
          question: '打脸频率要每三章一次还是每五章一次？',
          options: [
            { label: '三章', tradeoff: '更密集' },
            { label: '五章', tradeoff: '更克制' }
          ],
          recommendedOption: '三章',
          reason: '番茄平台留存'
        },
        { category: 'unknown', question: '无效', options: [], recommendedOption: '', reason: '' }
      ]
    })
    expect(result.authorDecisions).toHaveLength(1)
    expect(result.authorDecisions?.[0]).toMatchObject({ category: 'major-branch', recommendedOption: '公开' })
    expect(result.authorDecisions?.[0].id).toMatch(/^decision-/)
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

  it('待作者确认项不阻断闭环，并以最后一轮有效评估为准', async () => {
    const authorDecision = {
      category: 'world-rule',
      question: '禁术代价是否永久损伤记忆？',
      options: [
        { label: '永久损伤', tradeoff: '代价不可撤销' },
        { label: '阶段失忆', tradeoff: '保留恢复空间' }
      ],
      recommendedOption: '永久损伤',
      reason: '当前结局以永久失去为代价'
    }
    const result = await runGrillLoop({
      initial: '已采用永久损伤的工件',
      maxRounds: 2,
      critic: async () => parseGrillAssessment({ ok: true, issues: [], authorDecisions: [authorDecision] }),
      repair: async artifact => artifact
    })
    expect(result.converged).toBe(true)
    expect(result.repairs).toBe(0)
    expect(result.authorDecisions).toHaveLength(1)
    expect(result.authorDecisions[0].recommendedOption).toBe('永久损伤')
  })

  it('后续有效轮会替换旧待决项，避免呈现已被修订淘汰的问题', async () => {
    const first = parseGrillAssessment({
      ok: false,
      issues: [{ severity: '中', problem: '需要补因果桥' }],
      authorDecisions: [{
        category: 'setting-conflict', question: '旧问题？',
        options: [{ label: '甲', tradeoff: '代价甲' }, { label: '乙', tradeoff: '代价乙' }],
        recommendedOption: '甲', reason: '旧稿暂定甲'
      }]
    })
    const second = parseGrillAssessment({ ok: true, issues: [], authorDecisions: [] })
    let round = 0
    const result = await runGrillLoop({
      initial: '首稿', maxRounds: 2,
      critic: async () => (++round === 1 ? first : second),
      repair: async () => '修订稿'
    })
    expect(result.artifact).toBe('修订稿')
    expect(result.authorDecisions).toEqual([])
  })

  it('工件修订后复核失败时不沿用旧稿待决项', async () => {
    const first = parseGrillAssessment({
      ok: false,
      issues: [{ severity: '高', problem: '设定冲突' }],
      authorDecisions: [{
        category: 'setting-conflict', question: '旧稿二选一？',
        options: [{ label: '甲', tradeoff: '代价甲' }, { label: '乙', tradeoff: '代价乙' }],
        recommendedOption: '甲', reason: '旧稿暂定甲'
      }]
    })
    let round = 0
    const result = await runGrillLoop({
      initial: '首稿', maxRounds: 2,
      critic: async () => {
        if (++round === 1) return first
        throw new Error('复核超时')
      },
      repair: async () => '修订稿'
    })
    expect(result.stopReason).toBe('critic-failed')
    expect(result.authorDecisions).toEqual([])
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
