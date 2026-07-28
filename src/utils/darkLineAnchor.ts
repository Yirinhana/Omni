// 暗线 id → 明线段的锚点映射。
//
// v55 实测：伏笔计划把兑现点写成了暗线 id（payoffAt="D2"/"D5"），校验器只认明线段 id，
// 于是报「匹配不到任何明线段 id」——这句话没法行动，作者看不出是"写错 id"
// 还是"这条伏笔本身有问题"。
//
// 而暗线事件自己写着它与哪一段明线交汇（intersections[].withSegment），
// 所以 D-id 能**按数据**映射回明线段，不用猜。映射之后真相才露出来：
//   F3 plantAt=B3、payoffAt=D2 → D2 交汇于 B2 → 兑现早于埋设，时序倒置。
//
// 只做映射，不替模型改数据；映射不出来就如实返回 null。

export interface DarkEventLike {
  id?: string
  intersections?: ReadonlyArray<{ withSegment?: string }>
}

export function resolveDarkLineAnchor(ref: string, dark: readonly DarkEventLike[]): string | null {
  const key = (ref || '').trim()
  if (!key) return null
  const event = dark.find(d => (d.id || '').trim() === key)
  if (!event) return null
  const segments = (event.intersections || [])
    .map(x => (x?.withSegment || '').trim())
    .filter(Boolean)
  // 取最后一个交汇点：兑现应落在这条暗线最晚露头的地方
  return segments.length ? segments[segments.length - 1] : null
}
