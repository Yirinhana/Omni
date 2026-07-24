// 定调文档（G7.5）类型与校验。

export interface TuningSellingPoint {
  concept: string
  manifestation: string
  whySticky: string
}

export interface TuningNarrativeStrategy {
  povPolicy: string
  suspenseDesign: string
  positioning: string
  hookSequence: string
}

export interface TuningFaction {
  name: string
  backing: string
  dyingProof: string
}

export interface TuningWorldEcology {
  factions: TuningFaction[]
  worldDecayEvidence: string
  saviorDemand: string
  routeMap: string
}

export interface TuningDoc {
  elements: string[]
  road: string
  justification: string
  sellingPoint: TuningSellingPoint
  narrativeStrategy: TuningNarrativeStrategy
  worldEcology: TuningWorldEcology
  createdAt?: string
}

/** 宽容规整：缺字段给空串/空数组，不报错（对齐 canon 解析风格）。 */
export function coerceTuningDoc(raw: any, elements: string[]): TuningDoc | null {
  if (!raw || typeof raw !== 'object') return null
  const sp = raw.sellingPoint && typeof raw.sellingPoint === 'object' ? raw.sellingPoint : {}
  const ns = raw.narrativeStrategy && typeof raw.narrativeStrategy === 'object' ? raw.narrativeStrategy : {}
  const we = raw.worldEcology && typeof raw.worldEcology === 'object' ? raw.worldEcology : {}
  return {
    elements,
    road: String(raw.road || ''),
    justification: String(raw.justification || ''),
    sellingPoint: {
      concept: String(sp.concept || ''),
      manifestation: String(sp.manifestation || ''),
      whySticky: String(sp.whySticky || '')
    },
    narrativeStrategy: {
      povPolicy: String(ns.povPolicy || ''),
      suspenseDesign: String(ns.suspenseDesign || ''),
      positioning: String(ns.positioning || ''),
      hookSequence: String(ns.hookSequence || '')
    },
    worldEcology: {
      factions: Array.isArray(we.factions)
        ? we.factions.map((f: any) => ({
            name: String(f?.name || ''),
            backing: String(f?.backing || ''),
            dyingProof: String(f?.dyingProof || '')
          })).filter((f: TuningFaction) => f.name)
        : [],
      worldDecayEvidence: String(we.worldDecayEvidence || ''),
      saviorDemand: String(we.saviorDemand || ''),
      routeMap: String(we.routeMap || '')
    },
    createdAt: new Date().toISOString()
  }
}

/** 定调校验：五问必须齐全、势力必须有母题、卖点必须具现。返回违规列表（空=全过）。 */
export function checkTuningDoc(doc: TuningDoc): string[] {
  const violations: string[] = []
  if (!doc.road.trim()) violations.push('定调缺"道路"（结局机制）')
  if (!doc.justification.trim()) violations.push('定调缺"凭啥"（合理性支撑）')
  if (!doc.sellingPoint.manifestation.trim()) violations.push('定调缺"卖点具现"（读者记得住的画面/意象）')
  if (!doc.narrativeStrategy.povPolicy.trim()) violations.push('定调缺"视角策略"')
  if (!doc.narrativeStrategy.hookSequence.trim()) violations.push('定调缺"读者钩子排序"')
  if (!doc.worldEcology.factions.length) violations.push('定调缺"世界生态"（至少一个势力）')
  for (const f of doc.worldEcology.factions) {
    if (!f.backing.trim()) violations.push(`势力「${f.name}」缺 backing 母题`)
    if (!f.dyingProof.trim()) violations.push(`势力「${f.name}」缺 dyingProof（如何证明世界在坏掉）`)
  }
  if (!doc.worldEcology.routeMap.trim()) violations.push('定调缺"整体路线"')
  return violations
}
