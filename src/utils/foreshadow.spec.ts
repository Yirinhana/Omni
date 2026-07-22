import { describe, it, expect } from 'vitest'
import {
  addForeshadow, payoffForeshadow, dropForeshadow, openForeshadows,
  plannedPayoffCovers, formatForeshadowsForPrompt, syncForeshadowPlan, activateForeshadowPlans,
  type ForeshadowEntry
} from './foreshadow'

function entry(patch: Partial<ForeshadowEntry>): ForeshadowEntry {
  return {
    id: 'fs-1-abcde',
    text: '林晚的钥匙每天重新长锈',
    plantedChapter: 3,
    status: 'open',
    createdAt: '2026-07-21T00:00:00.000Z',
    ...patch
  }
}

describe('addForeshadow', () => {
  it('新增 open 条目：id 带 fs- 前缀，记录埋设章与计划兑现', () => {
    const next = addForeshadow([], ' 林晚的钥匙每天重新长锈 ', 3, '第 4-6 章')
    expect(next).toHaveLength(1)
    expect(next[0].id).toMatch(/^fs-/)
    expect(next[0].text).toBe('林晚的钥匙每天重新长锈')
    expect(next[0].plantedChapter).toBe(3)
    expect(next[0].plannedPayoff).toBe('第 4-6 章')
    expect(next[0].status).toBe('open')
    expect(next[0].createdAt).toBeTruthy()
  })
  it('plannedPayoff 可空；空 text 不加', () => {
    const next = addForeshadow([], '井底的第二双脚印', 1)
    expect(next[0].plannedPayoff).toBeUndefined()
    expect(addForeshadow([], '   ', 1)).toHaveLength(0)
  })
  it('重复 text（含已终态留痕）不重复加，原样返回传入引用', () => {
    const first = addForeshadow([], '林晚的钥匙每天重新长锈', 3)
    const paid = payoffForeshadow(first, first[0].id, 5)!
    const again = addForeshadow(paid, '林晚的钥匙每天重新长锈', 7)
    expect(again).toBe(paid)
    expect(again).toHaveLength(1)
  })
})

describe('payoffForeshadow', () => {
  it('找到 open 条目 → paid，记兑现章与 paidAt，原列表不变', () => {
    const list = addForeshadow([], '井底的第二双脚印', 2)
    const next = payoffForeshadow(list, list[0].id, 9)!
    expect(next[0].status).toBe('paid')
    expect(next[0].payoffChapter).toBe(9)
    expect(next[0].paidAt).toBeTruthy()
    expect(list[0].status).toBe('open')
  })
  it('找不到或已终态 → null', () => {
    const list = addForeshadow([], '井底的第二双脚印', 2)
    expect(payoffForeshadow(list, 'fs-不存在', 9)).toBeNull()
    const paid = payoffForeshadow(list, list[0].id, 9)!
    expect(payoffForeshadow(paid, list[0].id, 10)).toBeNull()
  })
})

describe('dropForeshadow', () => {
  it('open → dropped（留痕不删）；找不到/已终态 → null', () => {
    const list = addForeshadow([], '井底的第二双脚印', 2)
    const next = dropForeshadow(list, list[0].id)!
    expect(next).toHaveLength(1)
    expect(next[0].status).toBe('dropped')
    expect(dropForeshadow(next, list[0].id)).toBeNull()
    expect(dropForeshadow(list, 'fs-不存在')).toBeNull()
  })
})

describe('openForeshadows', () => {
  it('只留 open', () => {
    let list = addForeshadow([], '甲', 1)
    list = addForeshadow(list, '乙', 2)
    list = payoffForeshadow(list, list[0].id, 5)!
    expect(openForeshadows(list).map(e => e.text)).toEqual(['乙'])
  })
})

describe('plannedPayoffCovers', () => {
  it('区间/单章/不可解析写法', () => {
    expect(plannedPayoffCovers('第 4-6 章', 5)).toBe(true)
    expect(plannedPayoffCovers('第4-6章', 4)).toBe(true)
    expect(plannedPayoffCovers('第 4-6 章', 7)).toBe(false)
    expect(plannedPayoffCovers('第 5 章', 5)).toBe(true)
    expect(plannedPayoffCovers('卷二末', 5)).toBe(false)
    expect(plannedPayoffCovers(undefined, 5)).toBe(false)
  })
})

describe('canon foreshadow plan', () => {
  const plans = [{
    content: '门槛外总有一深一浅两枚泥印',
    plantAt: 'B2',
    payoffAt: 'B3',
    servesMystery: '第二双脚印是谁留下的？'
  }]

  it('幂等同步计划；未埋设的删表即撤，已埋设的叙事债务保留', () => {
    const seeded = syncForeshadowPlan([], plans)
    expect(seeded).toHaveLength(1)
    expect(seeded[0]).toMatchObject({
      source: 'canon-plan', plantedChapter: 0, plantAt: 'B2', payoffAt: 'B3', plannedPayoff: 'B3', status: 'open'
    })
    expect(syncForeshadowPlan(seeded, plans)).toBe(seeded)
    expect(syncForeshadowPlan(seeded, [])).toEqual([])

    const planted = activateForeshadowPlans(seeded, ['B2'], ['B1', 'B2', 'B3'], 5)
    expect(planted[0].plantedChapter).toBe(5)
    expect(syncForeshadowPlan(planted, [])).toBe(planted)
  })

  it('未到弧段不激活；跳过后到更晚弧段也会补记实际埋设章', () => {
    const seeded = syncForeshadowPlan([], plans)
    expect(activateForeshadowPlans(seeded, ['B1'], ['B1', 'B2', 'B3'], 2)).toBe(seeded)
    const late = activateForeshadowPlans(seeded, ['B3'], ['B1', 'B2', 'B3'], 8)
    expect(late[0].plantedChapter).toBe(8)
  })

  it('未来计划不进史官；埋设、兑现、逾期与末卷窗口按弧段置顶', () => {
    const seeded = syncForeshadowPlan([], plans)
    expect(formatForeshadowsForPrompt(seeded, 2, {
      currentSegments: ['B1'], segmentOrder: ['B1', 'B2', 'B3', 'B4']
    })).toBe('')

    const planted = activateForeshadowPlans(seeded, ['B2'], ['B1', 'B2', 'B3', 'B4'], 5)
    expect(formatForeshadowsForPrompt(planted, 5, {
      currentSegments: ['B2'], segmentOrder: ['B1', 'B2', 'B3', 'B4']
    })).toContain('【本段埋设】')
    expect(formatForeshadowsForPrompt(planted, 7, {
      currentSegments: ['B3'], segmentOrder: ['B1', 'B2', 'B3', 'B4']
    })).toContain('【本段兑现】')
    expect(formatForeshadowsForPrompt(planted, 9, {
      currentSegments: ['B4'], segmentOrder: ['B1', 'B2', 'B3', 'B4']
    })).toContain('【兑现逾期】')

    const finalPlan = syncForeshadowPlan([], [{ ...plans[0], payoffAt: '末卷' }])
    const finalPlanted = activateForeshadowPlans(finalPlan, ['B2'], ['B1', 'B2', 'B3'], 5)
    expect(formatForeshadowsForPrompt(finalPlanted, 10, {
      currentSegments: ['B3'], segmentOrder: ['B1', 'B2', 'B3'], isFinalVolume: true
    })).toContain('【末卷兑现】')
  })
})

describe('formatForeshadowsForPrompt', () => {
  it('渲染 open 条目（埋设章 + 正文 + 计划兑现），终态不出现', () => {
    let list = addForeshadow([], '林晚的钥匙每天重新长锈', 3, '第 4-6 章')
    list = addForeshadow(list, '井底的第二双脚印', 8)
    list = payoffForeshadow(list, list[1].id, 9)!
    const t = formatForeshadowsForPrompt(list, 2)
    expect(t).toContain('【未兑现伏笔')
    expect(t).toContain('（埋于第 3 章）林晚的钥匙每天重新长锈（计划兑现：第 4-6 章）')
    expect(t).not.toContain('井底')
  })
  it('plannedPayoff 覆盖 currentChapter 的置顶标【临近兑现】', () => {
    let list = addForeshadow([], '远处的一条', 1, '第 20 章')
    list = addForeshadow(list, '临近的一条', 2, '第 4-6 章')
    const t = formatForeshadowsForPrompt(list, 5)
    const nearIdx = t.indexOf('【临近兑现】（埋于第 2 章）临近的一条')
    expect(nearIdx).toBeGreaterThan(-1)
    expect(nearIdx).toBeLessThan(t.indexOf('远处的一条'))
    expect(t.match(/【临近兑现】/g)).toHaveLength(1)
  })
  it('无 open 条目返回空串', () => {
    expect(formatForeshadowsForPrompt([], 5)).toBe('')
    const list = addForeshadow([], '甲', 1)
    expect(formatForeshadowsForPrompt(dropForeshadow(list, list[0].id)!, 5)).toBe('')
  })
})
