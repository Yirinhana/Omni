import { describe, expect, it } from 'vitest'
import { coerceArenaResult, formatArenaForLog } from './arena'

const candidate = (name: string) => ({
  name,
  coreDilemma: `${name}的核心困境：他只剩七天`,
  protagonistGoal: '活下去',
  opposition: '猎杀者',
  engine: '每活一天解锁一段真相',
  readerPromise: '反转爽感',
  longevity: '七天七阶段',
  risk: '时间锁审美疲劳',
  strengths: '钩子硬',
  fatalRisk: '结局难收'
})

const goodRaw = {
  finalists: [candidate('方向一'), candidate('方向二'), candidate('方向三')],
  recommended: 1,
  rationale: '方向二在连载驱动与锚点利用上最强'
}

describe('coerceArenaResult', () => {
  it('正常三决赛+推荐下标 → 通过', () => {
    const r = coerceArenaResult(goodRaw)
    expect(r).not.toBeNull()
    expect(r!.finalists).toHaveLength(3)
    expect(r!.recommended).toBe(1)
    expect(formatArenaForLog(r!)).toContain('（推荐）')
  })

  it('决赛不是 3 个 → null', () => {
    expect(coerceArenaResult({ ...goodRaw, finalists: [candidate('一'), candidate('二')] })).toBeNull()
    expect(coerceArenaResult({ ...goodRaw, finalists: [...goodRaw.finalists, candidate('四')] })).toBeNull()
  })

  it('recommended 越界/非整数 → null', () => {
    expect(coerceArenaResult({ ...goodRaw, recommended: 3 })).toBeNull()
    expect(coerceArenaResult({ ...goodRaw, recommended: -1 })).toBeNull()
    expect(coerceArenaResult({ ...goodRaw, recommended: '一' })).toBeNull()
  })

  it('候选缺名或缺核心困境 → null', () => {
    const bad = { ...goodRaw, finalists: [candidate('一'), { ...candidate('二'), name: '' }, candidate('三')] }
    expect(coerceArenaResult(bad)).toBeNull()
    const bad2 = { ...goodRaw, finalists: [candidate('一'), { ...candidate('二'), coreDilemma: '' }, candidate('三')] }
    expect(coerceArenaResult(bad2)).toBeNull()
  })

  it('非对象/缺 finalists → null', () => {
    expect(coerceArenaResult(null)).toBeNull()
    expect(coerceArenaResult({})).toBeNull()
  })
})
