// 小观点注入（自动化模式的低成本干预）。
// 设计要点：观点是"软约束"——注入 prompt 但不改 canon/契约等硬设定，冲突时硬设定优先；
// 有作用范围（全局/当前卷/下一章），章级用一次即熄灭；全部留痕（active:false 保留可回溯）。

export interface Viewpoint {
  id: string
  text: string
  scope: 'global' | 'volume' | 'chapter'
  volumeIndex?: number      // scope=volume 时锚定的卷（0-based）
  createdAt: string
  active: boolean
}

export function createViewpoint(text: string, scope: Viewpoint['scope'], volumeIndex?: number): Viewpoint {
  return {
    id: `vp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text: (text || '').trim(),
    scope,
    volumeIndex: scope === 'volume' ? volumeIndex : undefined,
    createdAt: new Date().toISOString(),
    active: true
  }
}

/**
 * 取当前适用的观点。
 * forPlanning=true（卷展开等规划任务）：全局 + 指定卷，不含章级（章级只影响下一章正文）。
 * forPlanning=false（写章）：全局 + 当前卷 + 章级。
 */
export function applicableViewpoints(list: Viewpoint[], volumeIndex: number, forPlanning: boolean): Viewpoint[] {
  return (list || []).filter(v => {
    if (!v.active || !v.text) return false
    if (v.scope === 'global') return true
    if (v.scope === 'volume') return v.volumeIndex === volumeIndex
    return !forPlanning   // chapter 级：只进写章
  })
}

export function formatViewpointsForPrompt(vps: Viewpoint[]): string {
  if (!vps.length) return ''
  const rows = vps.map(v => `- ${v.text}`)
  return `【作者插话·软约束（尽力遵守；与创作契约/故事CANON等硬设定冲突时，以硬设定为准）】\n${rows.join('\n')}\n`
}

/** 章级观点用一次即熄灭（写完一章调用）。不可变返回。 */
export function consumeChapterViewpoints(list: Viewpoint[]): Viewpoint[] {
  return (list || []).map(v => (v.active && v.scope === 'chapter') ? { ...v, active: false } : v)
}

/**
 * 只熄灭指定 id 的章级观点。
 * 治竞态：本章写作中途注入的观点没进本章 prompt，却被章末的全量消耗烧掉
 * （实测：第 4 章写到一半注观点，章末标记已消耗，正文哪章都没有）——
 * 章末只消耗"真正进了本章 prompt"的那批。
 */
export function consumeChapterViewpointsById(list: Viewpoint[], ids: string[]): Viewpoint[] {
  if (!ids.length) return list || []
  const idSet = new Set(ids)
  return (list || []).map(v => (v.active && v.scope === 'chapter' && idSet.has(v.id)) ? { ...v, active: false } : v)
}
