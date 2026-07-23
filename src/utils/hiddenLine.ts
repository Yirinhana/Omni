// 暗线台账：结局反推与明线/暗线分层。
// canon 管"真相是什么"（mysteries/villainPlan），本模块管"什么时候许写到哪层"——
// 史官写每章时只拿到：已解锁可写的谜底 + 未到期禁写清单。
// 卷纲 hiddenBeat 属于全知规划层，可能包含 truth，永不进入史官 prompt；公开露头由 plotLines.darkSlice 单独提供。
// 写完后用 findEarlyLeaks 确定性检查有没有提前点破。数据全部来自运行时 canon/卷纲，通用化。
import type { StoryCanon } from './storyCanon'

export interface HiddenLineVolume {
  number: number
  title?: string
  hiddenBeat?: string
}

/** "第3卷"/"卷三末"/"第四卷"/"第 5 卷" → 3/3/4/5；解析不了 → null（按"永不提前"保守处理）。 */
export function parseRevealVolume(revealBy: string | undefined | null): number | null {
  if (!revealBy) return null
  const t = revealBy.trim()
  const arabic = t.match(/第\s*(\d+)\s*卷/)?.[1] ?? t.match(/卷\s*(\d+)/)?.[1]
  if (arabic) return Number(arabic)
  const cn: Record<string, number> = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }
  // 两种语序都要接："第三卷"与"卷三（末）"
  const m = t.match(/第\s*([一二两三四五六七八九十])\s*卷/) ?? t.match(/卷\s*([一二两三四五六七八九十])/)
  if (m && cn[m[1]]) return cn[m[1]]
  if (/末卷|终卷|结局|大结局/.test(t)) return 999
  return null
}

interface MysteryLite {
  question: string
  answer: string
  revealBy?: string
}

/** 只供全书规划模型：答案可见，但每条都绑定最早揭示卷，早一卷都算硬违规。 */
export function buildMysteryRevealPlan(canon: StoryCanon | null | undefined): string {
  const mysteries: MysteryLite[] = (canon?.mysteries || []) as MysteryLite[]
  if (!mysteries.length) return ''
  return `【谜题揭示日程（全书规划硬约束）】\n${mysteries.map(m =>
    `- ${m.question}｜最早揭示：${m.revealBy || '末卷'}｜既定答案：${m.answer}`
  ).join('\n')}\n任何早于“最早揭示”卷的 opening/midpoint/climax/hook/hiddenBeat 与章纲，只能放可见线索，不得写出答案、结论或同义解释。`
}

/** 渲染给史官的暗线指导块：可写谜底 + 未到期禁写清单，不读取卷纲 hiddenBeat。 */
export function buildHiddenLineBlock(
  canon: StoryCanon | null | undefined,
  volumes: HiddenLineVolume[],
  currentVolumeIndex: number
): string {
  const lines: string[] = []
  const vol = volumes[currentVolumeIndex]
  const mysteries: MysteryLite[] = (canon?.mysteries || []) as MysteryLite[]
  if (mysteries.length) {
    const currentVol = (vol?.number ?? currentVolumeIndex + 1)
    const unlocked = mysteries.filter(m => {
      const rv = parseRevealVolume(m.revealBy)
      return rv !== null && rv <= currentVol
    })
    const locked = mysteries.filter(m => {
      const rv = parseRevealVolume(m.revealBy)
      return rv === null || rv > currentVol
    })
    if (unlocked.length) {
      lines.push(`【已解锁可写的真相】\n${unlocked.map(m => `- ${m.question}：${m.answer}`).join('\n')}`)
    }
    if (locked.length) {
      lines.push(`【未到期禁写清单（只许埋、不许点破）】\n${locked.map(m => `- ${m.question}（揭示窗口：${m.revealBy || '后文'}）`).join('\n')}`)
    }
  }
  const vp = canon?.villainPlan
  if (vp?.publicCover) {
    lines.push(`【反派可见侧】${vp.who} 当前对外呈现：${vp.publicCover}。只按正文证据写，不推演其真实计划。`)
  }
  if (!lines.length) return ''
  return `【暗线状态（写作时遵守：明线事件铺在暗线上，未到期只埋不揭）】\n${lines.join('\n\n')}`
}

/** 把谜底答案切成泄露 marker：按标点切分取 ≥6 字片段（最多 3 段），太短/没有则跳过。 */
function answerMarkers(answer: string): string[] {
  return answer
    .split(/[，。；、！？：\s]/)
    .map(s => s.trim())
    .filter(s => s.length >= 6)
    .slice(0, 3)
}

/** 确定性泄露检测：未到期谜底的 answer 片段出现在正文里即算点破。返回命中 marker。 */
export function findEarlyLeaks(
  text: string,
  canon: StoryCanon | null | undefined,
  currentVolumeIndex: number,
  currentVolumeNumber?: number,
  options: { includeVillainPlan?: boolean } = {}
): string[] {
  if (!text || !canon) return []
  const currentVol = currentVolumeNumber ?? currentVolumeIndex + 1
  const hits = new Set<string>()
  for (const m of (canon.mysteries || []) as MysteryLite[]) {
    const rv = parseRevealVolume(m.revealBy)
    if (rv !== null && rv <= currentVol) continue // 已解锁，许写
    for (const marker of answerMarkers(m.answer || '')) {
      if (text.includes(marker)) hits.add(marker)
    }
  }
  // 反派暗面：truePlan 的片段同样未到期禁写
  if (options.includeVillainPlan !== false) {
    const tp = canon.villainPlan?.truePlan || ''
    for (const marker of answerMarkers(tp)) {
      if (text.includes(marker)) hits.add(marker)
    }
  }
  return [...hits]
}
