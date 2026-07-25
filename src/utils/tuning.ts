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
  // 定调师自修剪的驱动器清单优先（它有权把调性标签/装饰从提取粗筛里剔除——真机 v38：
  // 提取层屡把「无cp」「独狼」抽进 elements，定调想删删不掉，移除测试判死杀书）；
  // 模型没给/给空才回退到提取层的原始清单。
  const pruned = Array.isArray(raw.elements)
    ? raw.elements.map((e: any) => String(e || '').trim()).filter(Boolean)
    : []
  return {
    elements: pruned.length ? pruned : elements,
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

/** 把 doc 里所有字符串字段拍平成 [字段名, 值] 列表，供"全文级"校验扫。 */
function flattenTuningStrings(doc: TuningDoc): Array<[string, string]> {
  const out: Array<[string, string]> = [
    ['road', doc.road],
    ['justification', doc.justification],
    ['sellingPoint.concept', doc.sellingPoint.concept],
    ['sellingPoint.manifestation', doc.sellingPoint.manifestation],
    ['sellingPoint.whySticky', doc.sellingPoint.whySticky],
    ['narrativeStrategy.povPolicy', doc.narrativeStrategy.povPolicy],
    ['narrativeStrategy.suspenseDesign', doc.narrativeStrategy.suspenseDesign],
    ['narrativeStrategy.positioning', doc.narrativeStrategy.positioning],
    ['narrativeStrategy.hookSequence', doc.narrativeStrategy.hookSequence],
    ['worldEcology.worldDecayEvidence', doc.worldEcology.worldDecayEvidence],
    ['worldEcology.saviorDemand', doc.worldEcology.saviorDemand],
    ['worldEcology.routeMap', doc.worldEcology.routeMap]
  ]
  for (const f of doc.worldEcology.factions) {
    out.push([`factions[${f.name}].backing`, f.backing], [`factions[${f.name}].dyingProof`, f.dyingProof])
  }
  return out
}

/** 不许"触及边界前提前停"：任何字段出现推托话术即违规。 */
const DEFER_PATTERNS = ['待定', '后续再定', '以后再']

/** 道路的动作词白名单：一个能落成终局场景的道路，句子里几乎必有处置/致使类动词。 */
const ROAD_ACTION_CHARS = ['把', '让', '用', '以']

/** 元素移除测试的匹配窗：把元素切成 2-4 字滑窗片段，任一片段命中推导链即算"出现"。 */
function elementSlices(element: string): string[] {
  const e = element.trim()
  if (e.length < 2) return e ? [e] : []
  const slices: string[] = [e]
  for (let len = 2; len <= Math.min(4, e.length); len++) {
    for (let i = 0; i + len <= e.length; i++) slices.push(e.slice(i, i + len))
  }
  return slices
}

/** 调性/平台标签词表：这些是写法约束不是故事驱动器，移除测试跳过它们。 */
const STYLE_TAG_PATTERNS = ['番茄', '起点', '爽文', '无敌流', '升级流', '系统流', '开篇即爽', '快节奏', '慢热', '战斗干脆', '有脑', '无脑', '圣母', '慢节奏', '流爽', '无cp', '独狼', '大女主', '无女主', '单女主', '群像']

/** 判断元素是否为调性/平台标签（命中词表即视为写法约束，不参与移除测试）。 */
export function isStyleTag(element: string): boolean {
  const e = (element || '').trim().toLowerCase()
  if (!e) return false
  return STYLE_TAG_PATTERNS.some(p => e.includes(p.toLowerCase()))
}

/** 定调校验：五问必须齐全、势力必须有母题、卖点必须具现。返回违规列表（空=全过）。
 *  另含三条 SK-FORGE 采纳校验：推托话术禁令、哲学命题式道路禁令、核心元素移除测试。 */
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

  // (a) 横向三追问纪律的程序兜底：任何字段不许"待定/后续再定/以后再"——触及边界前提前停判不达标。
  for (const [field, value] of flattenTuningStrings(doc)) {
    const hit = DEFER_PATTERNS.find(p => value.includes(p))
    if (hit) violations.push(`字段 ${field} 出现推托话术「${hit}」：触及边界前提前停，不达标`)
  }

  // (b) 底层命题/道路禁止哲学命题式：纯抽象词（很短、或没有任何处置/致使动作词）落不成可写终局场景。
  //     启发式初版：长度 <15 字，或不含 把/让/用/以 任一动作字，判哲学命题式道路。
  const road = doc.road.trim()
  if (road && (road.length < 15 || !ROAD_ACTION_CHARS.some(c => road.includes(c)))) {
    violations.push('道路是哲学命题式表述（落不成具体终局场景）：必须含具体名词/机制与动作（把/让/用/以），且不低于 15 字')
  }

  // (c) 核心元素移除测试：每个元素必须是推导驱动器，不是装饰标签——
  //     元素必须出现在 road/justification/sellingPoint.manifestation/routeMap 至少一处。
  //     弱校验初版：元素按 2-4 字滑窗切片做子串匹配（兼容近义改写时仍共享片段的情形），
  //     任一片段命中即算出现；切片法偏宽松（宁可放过），真装饰标签才抓得出来。
  //     调性/平台标签不是故事驱动器（「番茄」「无敌流」「开篇即爽」这类），不参与移除测试——
  //     它们约束写法不约束推导链（真机 v37：三个调性标签被判装饰标签，定调两次不达标杀书）。
  const haystack = [doc.road, doc.justification, doc.sellingPoint.manifestation, doc.worldEcology.routeMap].join('\n')
  for (const el of doc.elements) {
    if (isStyleTag(el)) continue
    const slices = elementSlices(el)
    if (slices.length && !slices.some(s => haystack.includes(s))) {
      violations.push(`元素「${el}」是装饰标签：移除后推导链不受任何影响`)
    }
  }
  return violations
}
