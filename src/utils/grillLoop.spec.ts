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

/**
 * v46/v47 两轮验收的实测缺陷：两本书 repairs 都是 0——修订路径从来没成功跑起来过。
 * ① v46：repair 抛异常零重试。canon 的 repair 是整份重新生成（6 个 throw 点），
 *    一次"核心层输出被截断（17574 字）"就 repair-failed 收场。
 * ② v47：critic 调用失败也占轮次预算。findingsByRound=[0,0,8]——前两轮 critic invalid，
 *    第三轮才拿到 8 个有效发现，但 round===maxRounds 直接返回，一次修订都没跑。
 */
describe('runGrillLoop · 修订预算与重试（v46/v47 回归线）', () => {
  it('修订抛异常先重试一次，重试成功即继续闭环', async () => {
    const critic = vi.fn()
      .mockResolvedValueOnce(flawed())
      .mockResolvedValueOnce(clean())
    let attempts = 0
    const repair = vi.fn(async () => {
      if (++attempts === 1) throw new Error('canon 核心层输出被截断（17574 字，未闭合）')
      return '修订稿'
    })

    const result = await runGrillLoop({ initial: '首稿', maxRounds: 3, critic, repair })

    expect(attempts).toBe(2)
    expect(result.repairs).toBe(1)
    expect(result.converged).toBe(true)
    expect(result.stopReason).toBe('clean')
  })

  it('修订两次都失败才判 repair-failed，且失败原因进未闭环项', async () => {
    const repair = vi.fn(async () => { throw new Error('canon 核心层输出被截断') })
    const result = await runGrillLoop({
      initial: '首稿', maxRounds: 3, critic: async () => flawed(), repair
    })

    expect(repair).toHaveBeenCalledTimes(2)
    expect(result.stopReason).toBe('repair-failed')
    expect(result.repairs).toBe(0)
    expect(result.unresolvedIssues.some(i => i.problem.includes('输出被截断'))).toBe(true)
  })

  it('拷问官调用失败不占修订预算——失败轮之后仍能修订（v47 根因）', async () => {
    const invalid: GrillAssessment = { ok: false, valid: false, issues: [], error: '拷问官输出不可解析' }
    const critic = vi.fn()
      .mockResolvedValueOnce(invalid)
      .mockResolvedValueOnce(invalid)
      .mockResolvedValueOnce(flawed())
      .mockResolvedValueOnce(clean())
    const repair = vi.fn(async () => '修订稿')

    const result = await runGrillLoop({ initial: '首稿', maxRounds: 3, critic, repair })

    // 旧实现：三轮全被无效复核吃掉，第三轮拿到发现却 round===maxRounds 直接返回，repairs=0
    expect(result.repairs).toBe(1)
    expect(result.converged).toBe(true)
  })

  it('拷问官连续失败超出重试预算才判 critic-failed', async () => {
    const invalid: GrillAssessment = { ok: false, valid: false, issues: [], error: '拷问官输出不可解析' }
    const critic = vi.fn(async () => invalid)
    const result = await runGrillLoop({
      initial: '首稿', maxRounds: 2, critic, repair: async () => '修订稿'
    })

    expect(result.stopReason).toBe('critic-failed')
    expect(result.repairs).toBe(0)
    // 不许无限重试烧钱
    expect(critic.mock.calls.length).toBeLessThanOrEqual(6)
  })

  it('最后一轮是终验轮：拿到发现也不再修订（保持既有语义）', async () => {
    const critic = vi.fn()
      .mockResolvedValueOnce(flawed())
      .mockResolvedValueOnce(flawed())
    const repair = vi.fn(async () => '修订稿')

    const result = await runGrillLoop({ initial: '首稿', maxRounds: 2, critic, repair })

    expect(repair).toHaveBeenCalledTimes(1)
    expect(result.stopReason).toBe('max-rounds')
  })
})

/**
 * v48 实测暴露：findingsByRound=[13, 8, 12]——第一轮修订 13→8 是改好了，
 * 第二轮 8→12 是改坏了，而循环照单全收（沿用了更糟的那一稿）。
 * 这与明暗线返工"无条件采纳返工稿"是同一类 bug，v0.35.1 已在那边统一到 pickCleanerDraft，
 * 拷问循环自己却没用上。修订让问题变多时，应当回退到修订前的工件。
 */
describe('runGrillLoop · 修订变糟时回退（v48 回归线）', () => {
  const withIssues = (n: number): GrillAssessment => ({
    ok: false,
    valid: true,
    issues: Array.from({ length: n }, (_, i) => ({
      severity: '高', branch: 'b', where: 'w', problem: `问题${i}`, fix: '修'
    }))
  })

  it('修订让发现变多时，沿用修订前的工件', async () => {
    const critic = vi.fn()
      .mockResolvedValueOnce(withIssues(13))
      .mockResolvedValueOnce(withIssues(8))
      .mockResolvedValueOnce(withIssues(12))
    let n = 0
    const repair = vi.fn(async () => `稿${++n}`)

    const result = await runGrillLoop({ initial: '首稿', maxRounds: 3, critic, repair })

    // 第 2 稿（8 处）比第 3 稿（12 处）干净，末态该是第 2 稿
    expect(result.artifact).toBe('稿1')
    expect(result.unresolvedIssues).toHaveLength(8)
  })

  it('修订持续改善时正常沿用最新稿', async () => {
    const critic = vi.fn()
      .mockResolvedValueOnce(withIssues(10))
      .mockResolvedValueOnce(withIssues(6))
      .mockResolvedValueOnce(withIssues(2))
    let n = 0
    const repair = vi.fn(async () => `稿${++n}`)

    const result = await runGrillLoop({ initial: '首稿', maxRounds: 3, critic, repair })

    expect(result.artifact).toBe('稿2')
    expect(result.unresolvedIssues).toHaveLength(2)
  })
})
