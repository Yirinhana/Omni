// 伏笔计划时序确定性收口。
//
// v50 实测 plotLine 违规之一：「伏笔计划 F8 时序倒置：plantAt=B5 必须严格早于 payoffAt=B5」。
// 埋设与兑现落在同一弧段 = 退化伏笔（读者还没忘就揭了，等于没埋）。
//
// 这条规则 canon prompt 里写过两遍，模型照样犯——因为它要跨数组记账。
// **跨字段记账这类事程序能确定性判死，就不该丢给模型**（同 canonGuard 的思路）。
//
// 只修机械可判的那部分：埋设段之后还有段就把兑现顺延一段，已是最后一段就落到末卷。
// 引用了不存在的弧段时**不瞎改**——留给 checkPlotLines 去报，别用"修好了"掩盖真问题。

export interface ForeshadowPlanLike {
  content: string
  plantAt: string
  payoffAt: string
  servesMystery?: string
}

const FINAL_VOLUME = '末卷'

export function normalizeForeshadowPlanOrder<T extends ForeshadowPlanLike>(
  plan: readonly T[],
  segmentIds: readonly string[]
): { plan: T[]; fixed: number } {
  if (!plan.length || !segmentIds.length) return { plan: [...plan], fixed: 0 }
  let fixed = 0
  const next = plan.map(item => {
    const payoff = (item.payoffAt || '').trim()
    if (payoff === FINAL_VOLUME) return item              // 最终收束，合法
    const plantIdx = segmentIds.indexOf((item.plantAt || '').trim())
    const payoffIdx = segmentIds.indexOf(payoff)
    if (plantIdx < 0 || payoffIdx < 0) return item        // 引用了不存在的段：留给校验报
    if (payoffIdx > plantIdx) return item                 // 本来就合法

    fixed++
    const nextIdx = plantIdx + 1
    return {
      ...item,
      payoffAt: nextIdx < segmentIds.length ? segmentIds[nextIdx] : FINAL_VOLUME
    }
  })
  return { plan: next, fixed }
}

const CN_VOLUME_DIGIT: Record<string, number> = {
  一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10
}

/**
 * 把"卷记法"的弧段引用映射回真正的弧段 id。
 *
 * v51 实测：模型把 plantAt 写成 "V1（第1卷第1章）" 而不是 "B1"，
 * 12 条伏笔 × 2 字段 = 24 项校验全灭。prompt 里写着"如 B1"，模型照样换记法。
 *
 * 这不是猜——卷纲的 segments 数组就写着本卷覆盖哪几个弧段，是查表：
 * 埋设取该卷首段（尽量早），兑现取该卷末段（尽量晚）。
 * 认不出的原样返回，留给 checkPlotLines 去报，不用"修好了"掩盖问题。
 */
export function normalizeSegmentRef(
  ref: string,
  volumeSegments: readonly (readonly string[])[],
  kind: 'plant' | 'payoff'
): string {
  const text = (ref || '').trim()
  if (!text || text === FINAL_VOLUME) return text
  // 已经是合法段 id
  if (volumeSegments.some(segs => segs.includes(text))) return text

  const arabic = text.match(/V\s*(\d+)/i)?.[1] || text.match(/第\s*(\d+)\s*卷/)?.[1]
  const cn = text.match(/第\s*([一二三四五六七八九十])\s*卷/)?.[1]
  const volumeNo = arabic ? Number(arabic) : (cn ? CN_VOLUME_DIGIT[cn] : NaN)
  if (!Number.isFinite(volumeNo)) return text

  const segs = volumeSegments[volumeNo - 1]
  if (!segs?.length) return text
  return kind === 'plant' ? segs[0] : segs[segs.length - 1]
}
