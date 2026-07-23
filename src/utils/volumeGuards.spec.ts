import { describe, it, expect } from 'vitest'
import { checkExactVolumeConstraints, checkVolumeGuardrails, type VolumeGuardInput } from './volumeGuards'

// 造一卷：默认值全部合规，按用例覆盖差异字段
function vol(n: number, patch: Partial<VolumeGuardInput> = {}): VolumeGuardInput {
  return { number: n, title: `卷${n}`, arcState: `第${n}步`, pace: 'mixed', irreversible: `变化${n}`, ...patch }
}

describe('checkVolumeGuardrails', () => {
  it('全合规的卷纲返回空违规列表', () => {
    const volumes = [vol(1), vol(2), vol(3)]
    expect(checkVolumeGuardrails(volumes)).toEqual([])
  })

  it('缺 arcState 的卷被点名', () => {
    const volumes = [vol(1), vol(2, { arcState: undefined }), vol(3, { arcState: '  ' })]
    const v = checkVolumeGuardrails(volumes)
    expect(v).toHaveLength(2)
    expect(v[0]).toContain('第2卷')
    expect(v[0]).toContain('弧状态')
    expect(v[1]).toContain('第3卷')
  })

  it('相邻卷弧状态雷同判违规（含仅差空白）', () => {
    const volumes = [vol(1, { arcState: '站稳脚跟' }), vol(2, { arcState: '站稳 脚跟' })]
    const v = checkVolumeGuardrails(volumes)
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('雷同')
  })

  it('缺 irreversible 的卷被点名', () => {
    const volumes = [vol(1, { irreversible: '' }), vol(2)]
    const v = checkVolumeGuardrails(volumes)
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('第1卷')
    expect(v[0]).toContain('不可逆变量')
  })

  it('连续 fast 卷 >2 判违规，第 3 卷起每卷一条', () => {
    const volumes = [vol(1, { pace: 'fast' }), vol(2, { pace: 'fast' }), vol(3, { pace: 'fast' }), vol(4, { pace: 'fast' })]
    const v = checkVolumeGuardrails(volumes)
    expect(v).toHaveLength(2)
    expect(v[0]).toContain('第3卷')
    expect(v[0]).toContain('连续 3 卷')
    expect(v[1]).toContain('连续 4 卷')
  })

  it('连续 slow 卷 >2 判违规', () => {
    const volumes = [vol(1, { pace: 'slow' }), vol(2, { pace: 'slow' }), vol(3, { pace: 'slow' })]
    const v = checkVolumeGuardrails(volumes)
    expect(v).toHaveLength(1)
    expect(v[0]).toContain('slow')
  })

  it('mixed 或未标注 pace 会打断连排', () => {
    const volumes = [
      vol(1, { pace: 'fast' }), vol(2, { pace: 'fast' }),
      vol(3, { pace: 'mixed' }),
      vol(4, { pace: 'fast' }), vol(5, { pace: 'fast' }),
      vol(6, { pace: undefined }),
      vol(7, { pace: 'fast' }), vol(8, { pace: 'fast' })
    ]
    expect(checkVolumeGuardrails(volumes)).toEqual([])
  })

  it('空卷纲返回空违规列表', () => {
    expect(checkVolumeGuardrails([])).toEqual([])
  })

  it('规模失真：卷纲总章数超过目标 130% 被点名（15 章目标拆出 150 章）', () => {
    const volumes = Array.from({ length: 15 }, (_, i) => vol(i + 1, { chapters_target: 10 }))
    const v = checkVolumeGuardrails(volumes, 15)
    expect(v.some(x => x.includes('150') && x.includes('15'))).toBe(true)
    // 不超 130% 则不报
    const ok = [vol(1, { chapters_target: 8 }), vol(2, { chapters_target: 8 })]
    expect(checkVolumeGuardrails(ok, 15)).toEqual([])
  })

  it('一卷一章被点名（卷是节奏单元不是章节别名）', () => {
    const volumes = [vol(1, { chapters_target: 1 }), vol(2, { chapters_target: 7 }), vol(3, { chapters_target: 7 })]
    const v = checkVolumeGuardrails(volumes, 15)
    expect(v.some(x => x.includes('第1卷') && x.includes('节奏单元'))).toBe(true)
    // 单卷书不受此限
    expect(checkVolumeGuardrails([vol(1, { chapters_target: 1 })], 1)).toEqual([])
  })
})

describe('checkExactVolumeConstraints', () => {
  it('严格核对卷数、逐卷章数与总章数', () => {
    const volumes = [
      vol(1, { chapters_target: 5 }),
      vol(2, { chapters_target: 6 }),
      vol(3, { chapters_target: 4 })
    ]
    const issues = checkExactVolumeConstraints(volumes, {
      targetChapters: 15,
      targetVolumes: 3,
      volumeChapterTargets: [5, 5, 5]
    })
    expect(issues).toEqual([
      '第 2 卷应为 5 章，卷纲实际为 6 章',
      '第 3 卷应为 5 章，卷纲实际为 4 章'
    ])
  })

  it('未指定逐卷章数时仍严格核对卷数与总章数', () => {
    expect(checkExactVolumeConstraints([
      vol(1, { chapters_target: 7 }),
      vol(2, { chapters_target: 8 })
    ], { targetChapters: 15, targetVolumes: 3 })).toEqual([
      '用户指定 3 卷，卷纲实际为 2 卷'
    ])
  })

  it('完全符合硬约束时放行', () => {
    expect(checkExactVolumeConstraints([
      vol(1, { chapters_target: 5 }),
      vol(2, { chapters_target: 5 }),
      vol(3, { chapters_target: 5 })
    ], { targetChapters: 15, targetVolumes: 3, volumeChapterTargets: [5, 5, 5] })).toEqual([])
  })
})
