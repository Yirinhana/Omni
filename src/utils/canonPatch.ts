// canon 定点增量修订的补丁合并（A1-1 深化）。
//
// 拷问闭环原本的"修订"是把整份 canon 重新生成（buildStoryCanonOnce + repairNote），
// 于是继承了初次生成的全部失败模式——v46 实测就是被"核心层输出被截断（17574 字，未闭合）"
// 一次判死，closureRate 掉到 15.4%。v0.33.1 给它加了重试，但那只是多掷一次骰子。
//
// 定点补丁只重写被拷问点名的条目，输出体积小一个量级，截断风险随之下降。两条硬规矩：
//   ① 补丁没点到的字段原样保留（沿用 rewriteVolume「三层字段指令没点到的原样保留」的语义）
//   ② 补丁不许删条目——修订把一张角色卡悄悄弄没了，比不修还糟

import type { StoryCanon } from './storyCanon'

export interface CanonPatchResult {
  canon: StoryCanon
  /** 实际改动了什么，进操作日志给公子看 */
  applied: string[]
  /** 结构不合格被跳过的条目，不静默吞掉 */
  skipped: string[]
}

type AnyRecord = Record<string, unknown>

const isRecord = (v: unknown): v is AnyRecord => !!v && typeof v === 'object' && !Array.isArray(v)

/** 逐字段覆盖：补丁点到的才改，嵌套对象递归同理（数组整体替换——半个数组没有意义）。 */
function overlay<T>(base: T, patch: AnyRecord): T {
  const out: AnyRecord = { ...(base as unknown as AnyRecord) }
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue
    const current = out[key]
    out[key] = isRecord(value) && isRecord(current) ? overlay(current, value) : value
  }
  return out as unknown as T
}

/** 按主键合并一张列表：命中即逐字段覆盖，未命中即新增；原有条目一个都不删。 */
function mergeList<T>(
  list: readonly T[] | undefined,
  patchList: unknown,
  keyOf: (item: T) => string,
  label: string,
  applied: string[],
  skipped: string[]
): T[] | undefined {
  if (!Array.isArray(patchList)) return list ? [...list] : list
  const out: T[] = list ? [...list] : []
  patchList.forEach((raw, index) => {
    if (!isRecord(raw)) {
      skipped.push(`${label}[${index}]:非对象`)
      return
    }
    const key = String((raw as AnyRecord)[keyFieldOf(label)] ?? '').trim()
    if (!key) {
      skipped.push(`${label}[${index}]:缺主键`)
      return
    }
    const at = out.findIndex(item => keyOf(item) === key)
    if (at >= 0) {
      out[at] = overlay(out[at], raw)
      applied.push(`${label}:${key}`)
    } else {
      out.push(raw as unknown as T)
      applied.push(`${label}:${key}(新增)`)
    }
  })
  return out
}

function keyFieldOf(label: string): string {
  if (label === 'cards') return 'name'
  if (label === 'mysteries') return 'question'
  return 'id'
}

/** 单体字段：整体替换（这些本来就是一个对象/一句话，没有"部分"的说法）。 */
const SCALAR_FIELDS = ['endingDirection', 'protagonist'] as const
const OBJECT_FIELDS = ['villainPlan', 'endingPlan', 'storyEngine'] as const

export function mergeCanonPatch(canon: StoryCanon, patch: unknown): CanonPatchResult {
  const applied: string[] = []
  const skipped: string[] = []
  if (!isRecord(patch)) return { canon, applied, skipped }

  const next: StoryCanon = { ...canon }

  next.cards = mergeList(canon.cards, patch.cards, c => c.name, 'cards', applied, skipped) || canon.cards
  next.mysteries = mergeList(canon.mysteries, patch.mysteries, m => m.question, 'mysteries', applied, skipped) || canon.mysteries
  next.brightLine = mergeList(canon.brightLine, patch.brightLine, b => b.id, 'brightLine', applied, skipped)
  next.darkLine = mergeList(canon.darkLine, patch.darkLine, d => d.id, 'darkLine', applied, skipped)
  next.foreshadowPlan = mergeList(canon.foreshadowPlan, patch.foreshadowPlan, f => String((f as unknown as AnyRecord).content ?? ''), 'foreshadowPlan', applied, skipped)

  const nextRecord = next as unknown as AnyRecord
  const canonRecord = canon as unknown as AnyRecord
  for (const field of SCALAR_FIELDS) {
    const value = patch[field]
    if (typeof value === 'string' && value.trim()) {
      nextRecord[field] = value
      applied.push(field)
    }
  }
  for (const field of OBJECT_FIELDS) {
    const value = patch[field]
    if (isRecord(value)) {
      const current = canonRecord[field]
      nextRecord[field] = isRecord(current) ? overlay(current, value) : value
      applied.push(field)
    }
  }

  return { canon: applied.length ? next : canon, applied, skipped }
}
