// 拷问闭环率：按"问题身份"配对，而不是拿两轮的**数量**相减。
//
// 原公式是 (首轮发现数 − 末轮发现数) / 首轮发现数。末轮那些多半是拷问官对
// **修订稿**提的**新**问题，不是首轮那批没改掉的——分子在拿橘子减苹果。
//
// v54 实测：canon 首轮 8、末轮 7，报出 9.1%；而末轮那 7 条全是针对改后稿的新批评。
// v53 的 [14,11,0] 末轮恰好为 0 → 报 100%。**这指标只在批评者碰巧最后无话可说时才好看**，
// 对开放式文学批评者来说那是运气，不是质量。我拿它当头条数字报过好几轮，是错的。
//
// 正确做法：首轮的每一条，看它在末轮还在不在。批评者会换措辞，所以按归一化后的
// 字符二元组重合度判同，不做逐字比对；阈值取得保守——宁可把"其实是同一条"判成新问题
// （闭环率偏高会被末轮残留数拆穿），也不要把两件不同的事混成一条。

/** 判为同一条问题的二元组重合下限 */
const SAME_FINDING_THRESHOLD = 0.6
/** 短于此长度的文本不参与判同（信息量不够，容易乱配） */
const MIN_CHARS = 6

function normalize(text: string): string {
  return (text || '')
    .replace(/[\s　]/g, '')
    .replace(/[，。、；：！？「」『』《》〈〉（）()[\]【】…—\-·~,.;:!?'"`]/g, '')
    .toLowerCase()
}

function bigrams(text: string): Set<string> {
  const out = new Set<string>()
  for (let i = 0; i + 1 < text.length; i++) out.add(text.slice(i, i + 2))
  return out
}

/**
 * 重合系数：共有二元组 / 较短那条的二元组数。
 *
 * 不用 Dice：批评者复述同一条问题时常连带写上"性格不支持这个举动"这类补充，
 * 长度一悬殊 Dice 就被稀释（实测 0.47，同一条却判成两条）。
 * 除以较短那条对长短不一稳得多；MIN_CHARS 兜住"短句被长句包含"的误配。
 */
function similarity(a: string, b: string): number {
  const x = bigrams(a)
  const y = bigrams(b)
  if (!x.size || !y.size) return 0
  let shared = 0
  for (const g of x) if (y.has(g)) shared++
  return shared / Math.min(x.size, y.size)
}

/** 两条批评说的是不是同一件事 */
export function sameFinding(a: string, b: string): boolean {
  const left = normalize(a)
  const right = normalize(b)
  if (left.length < MIN_CHARS || right.length < MIN_CHARS) return false
  return similarity(left, right) >= SAME_FINDING_THRESHOLD
}

/**
 * 首轮问题里，末轮还赖着不走的有几条。
 * 一条末轮问题只能被认领一次——否则两条相似的首轮问题会都记到它头上。
 */
export function countPersistingFindings(first: readonly string[], last: readonly string[]): number {
  const claimed = new Set<number>()
  let persisting = 0
  for (const item of first) {
    for (let i = 0; i < last.length; i++) {
      if (claimed.has(i)) continue
      if (sameFinding(item, last[i])) {
        claimed.add(i)
        persisting++
        break
      }
    }
  }
  return persisting
}

export interface ClosureResult {
  /** 首轮问题数 */
  initial: number
  /** 首轮问题里被改掉的条数 */
  closed: number
  /** 首轮里还赖着的条数 */
  persisting: number
  /** 末轮剩下多少条（含新提出的）——"还欠着多少"，与闭环率是两件事 */
  residual: number
  closureRate: number
}

export function computeClosure(first: readonly string[], last: readonly string[]): ClosureResult {
  const persisting = countPersistingFindings(first, last)
  const closed = first.length - persisting
  return {
    initial: first.length,
    closed,
    persisting,
    residual: last.length,
    closureRate: first.length === 0 ? 1 : Number((closed / first.length).toFixed(4))
  }
}
