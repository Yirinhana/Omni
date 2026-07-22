// 明暗线剧情架构·期 1：canon 明线书/暗线书的程序校验。
// 设计见 docs/superpowers/specs/2026-07-22-ming-an-lines-and-workbench-plan.md §1.3/§1.6。
// 只报警不阻断——违规列表进日志（"明暗线校验⚠ …"），是否触发修订轮期 3 再定。
// 字段整体缺失（旧 canon）一律跳过，向后兼容；模型给了字段但内容不达标才报。

import type { CanonForeshadowPlan, StoryCanon } from './storyCanon'

/** 去空白归一（模型偶尔只改空格/换行，那也算没区别） */
const norm = (s: string) => (s || '').replace(/\s+/g, '')

/** 卷的最小结构（期 2 新增 segments：本卷覆盖的明线弧段 id），避免反向引用 composable 的 LongVolume */
export interface PlotLineVolume {
  segments?: string[]
}

/** stateDelta 四维硬结构（与不可逆变量同源） */
const DELTA_KEYS = ['地位', '关系', '能力', '真相'] as const

function foreshadowLeakSources(canon: StoryCanon, plan: CanonForeshadowPlan): string[] {
  const content = norm(plan.content)
  if (!content) return []
  const hidden = [
    ...(canon.mysteries || []).map(mystery => ({ label: 'mystery.answer', text: mystery.answer })),
    ...(canon.darkLine || []).flatMap(event => [
      { label: `${event.id || '?'} truth`, text: event.truth },
      { label: `${event.id || '?'} mask.readerBlind`, text: event.mask?.readerBlind || '' }
    ])
  ]
  return hidden
    .filter(item => {
      const hiddenText = norm(item.text)
      return hiddenText.length > 0
        && (content === hiddenText || (hiddenText.length >= 4 && content.includes(hiddenText)))
    })
    .map(item => item.label)
}

/** 写作侧安全边界：直接携带谜底/truth/readerBlind 的计划不许进入伏笔台账与史官。 */
export function safeForeshadowPlansForWriting(canon: StoryCanon): CanonForeshadowPlan[] {
  return (canon.foreshadowPlan || []).filter(plan => foreshadowLeakSources(canon, plan).length === 0)
}

/**
 * 明暗线校验：
 * 明线——段数≥1；每段四维至少一维实质变化；相邻段 result 与下段 goal 不得逐字相同（弧段链相叠）。
 * 暗线——每条事件至少一个交汇点；withSegment 必须匹配明线段 id；遮罩 readerSees/readerBlind
 *        都必填且不得相同（"可见即全泄"的废话）；truth 不得与 readerSees 逐字相同。
 * 闭环——endingPlan.conditionList 每条至少被一个 servesCondition 覆盖（原文匹配，空白归一）。
 * 伏笔——plantAt/payoffAt 必须引用明线段且前者严格早于后者；每条 mystery 至少有一条计划服务。
 * 返回违规描述列表（空 = 全过）。
 */
export function checkPlotLines(canon: StoryCanon): string[] {
  const violations: string[] = []
  const bright = canon.brightLine
  const dark = canon.darkLine

  // ── 明线书 ──
  if (bright) {
    if (bright.length < 1) {
      violations.push('明线书为空：brightLine 至少要有一段弧段（比卷细、比章粗，一段 3-8 章）')
    }
    for (const seg of bright) {
      const hasDelta = DELTA_KEYS.some(k => (seg.stateDelta?.[k] || '').trim())
      if (!hasDelta) violations.push(`明线段${seg.id || '?'}四维（地位/关系/能力/真相）无实质变化：真空段，弧没有往前推`)
    }
    // 弧段链相叠：N 段开局须承接 N-1 段 result，但逐字相同（去空白）= 换说法原地踏步
    for (let i = 1; i < bright.length; i++) {
      if (norm(bright[i].goal) && norm(bright[i].goal) === norm(bright[i - 1].result)) {
        violations.push(`明线段${bright[i].id || i + 1}的 goal 与上一段 result 逐字相同：弧段链相叠铁律（承接上段结果，但不许同义复读）`)
      }
    }
  }

  // ── 暗线书 + 条件闭环 ──
  if (dark) {
    const segIds = new Set((bright || []).map(s => s.id))
    for (const ev of dark) {
      const label = `暗线事件${ev.id || '?'}`
      if (!ev.intersections.length) {
        violations.push(`${label}没有交汇点：暗线自嗨，读者永远感知不到`)
      } else if (bright) {
        for (const x of ev.intersections) {
          if (!segIds.has(x.withSegment)) {
            violations.push(`${label}交汇点 withSegment="${x.withSegment}" 匹配不到任何明线段 id`)
          }
        }
      }
      const sees = (ev.mask?.readerSees || '').trim()
      const blind = (ev.mask?.readerBlind || '').trim()
      if (!sees || !blind) {
        violations.push(`${label}遮罩不完整：mask.readerSees 与 readerBlind 都必填`)
      } else if (norm(sees) === norm(blind)) {
        violations.push(`${label}遮罩写了"可见即全泄"的废话：readerSees 与 readerBlind 内容相同`)
      }
      if (norm(ev.truth) && norm(ev.truth) === norm(sees)) {
        violations.push(`${label}读者可见层与真相层逐字相同：可见即全泄，遮罩形同虚设`)
      }
    }
    // 闭环：每条终局条件至少一个暗线事件服务它（按原文匹配，含空白归一）
    const conditions = canon.endingPlan?.conditionList || []
    if (conditions.length) {
      const served = new Set(dark.map(d => norm(d.servesCondition || '')).filter(Boolean))
      for (const c of conditions) {
        if (!served.has(norm(c))) violations.push(`终局条件「${c.slice(0, 30)}」没有暗线事件服务：servesCondition 闭环断裂`)
      }
    }
  }

  // ── 伏笔计划（字段缺失=旧 canon，整段跳过；显式空数组则按新 schema 校验） ──
  if (canon.foreshadowPlan) {
    const segmentOrder = new Map((bright || []).map((segment, index) => [segment.id, index]))
    const mysteryByNorm = new Map((canon.mysteries || []).map(mystery => [norm(mystery.question), mystery.question]))
    const servedMysteries = new Set<string>()
    for (let index = 0; index < canon.foreshadowPlan.length; index++) {
      const item = canon.foreshadowPlan[index]
      const label = `伏笔计划F${index + 1}`
      const content = (item.content || '').trim()
      const plantAt = (item.plantAt || '').trim()
      const payoffAt = (item.payoffAt || '').trim()
      if (!content) violations.push(`${label}内容为空：没有可供读者看见并在后文回想的线索`)
      const leakSources = foreshadowLeakSources(canon, item)
      if (leakSources.length) {
        violations.push(`${label}内容直接携带隐藏知识（${leakSources.join('、')}）：禁止借伏笔计划把谜底/truth/readerBlind 送进史官`)
      }
      const plantIndex = segmentOrder.get(plantAt)
      const payoffIndex = payoffAt === '末卷' ? (bright || []).length : segmentOrder.get(payoffAt)
      if (plantIndex === undefined) violations.push(`${label} plantAt="${plantAt || '（空）'}" 匹配不到任何明线段 id`)
      if (payoffIndex === undefined) violations.push(`${label} payoffAt="${payoffAt || '（空）'}" 匹配不到任何明线段 id，且不是“末卷”`)
      if (plantIndex !== undefined && payoffIndex !== undefined && plantIndex >= payoffIndex) {
        violations.push(`${label}时序倒置：plantAt=${plantAt} 必须严格早于 payoffAt=${payoffAt}`)
      }
      const mysteryKey = norm(item.servesMystery || '')
      if (mysteryKey) {
        if (mysteryByNorm.has(mysteryKey)) servedMysteries.add(mysteryKey)
        else violations.push(`${label} servesMystery="${item.servesMystery}" 匹配不到 mysteries 中的 question 原文`)
      }
    }
    for (const [mysteryKey, question] of mysteryByNorm) {
      if (!servedMysteries.has(mysteryKey)) {
        violations.push(`核心谜题「${question.slice(0, 30)}」没有伏笔计划服务：每条 mystery 至少要有一条 foreshadowPlan`)
      }
    }
  }

  return violations
}

// ── 明暗线剧情架构·期 2：章级程序切片（不靠模型） ──
// 设计见同规划书 §1.4 第 4/6 条。红线：truth 与 mask.readerBlind 一个字都不许进
// 写给史官的任何文本——切片在这里就不给，不靠模型自觉。

/**
 * 该卷 segments 按章序比例切分给章：第 i 章落进第 floor(i × 段数 / 章数) 段。
 * 弧段按序铺满全卷，段界随实际章数自然对齐（段比章多时末段可能轮空，属正常）。
 * 卷无 segments 或 canon 无明线 → []（向后兼容旧书）。
 */
export function segmentsForChapter(
  canon: StoryCanon | null | undefined,
  volumes: PlotLineVolume[],
  volumeIndex: number,
  chapterPosInVolume: number,
  chapterCountInVolume: number
): string[] {
  if (!canon?.brightLine?.length || chapterCountInVolume < 1) return []
  if (chapterPosInVolume < 0 || chapterPosInVolume >= chapterCountInVolume) return []
  const volSegs = volumes[volumeIndex]?.segments || []
  if (!volSegs.length) return []
  const segIdx = Math.min(volSegs.length - 1, Math.floor(chapterPosInVolume * volSegs.length / chapterCountInVolume))
  return [volSegs[segIdx]]
}

/**
 * 本章暗线切片：本章落进的弧段所命中的暗线交汇点，渲染给史官。
 * 只含 surface/露头形式/读者可见侧——truth 与 mask.readerBlind 绝不进输出。无命中 → ''。
 */
export function buildDarkSlice(
  canon: StoryCanon | null | undefined,
  volumes: PlotLineVolume[],
  volumeIndex: number,
  chapterPosInVolume: number,
  chapterCountInVolume: number
): string {
  const segIds = new Set(segmentsForChapter(canon, volumes, volumeIndex, chapterPosInVolume, chapterCountInVolume))
  if (!segIds.size || !canon?.darkLine?.length) return ''
  const lines: string[] = []
  for (const ev of canon.darkLine) {
    for (const x of ev.intersections || []) {
      if (!segIds.has(x.withSegment)) continue
      lines.push(`- 暗线涌动：${ev.surface}（露头形式：${x.form}——${x.note}；此处读者只见：${ev.mask?.readerSees || ''}）`)
    }
  }
  return lines.join('\n')
}

/** 把 mask.readerBlind 切成泄露 marker：按标点切分取 ≥6 字片段（最多 3 段）——同 hiddenLine.answerMarkers 的思路 */
function blindMarkers(readerBlind: string): string[] {
  return readerBlind
    .split(/[，。；、！？：\s]/)
    .map(s => s.trim())
    .filter(s => s.length >= 6)
    .slice(0, 3)
}

/** 遮罩泄露闸：本章涉及暗线事件的 mask.readerBlind 片段出现在正文即算泄露，返回命中片段。 */
export function findMaskLeaks(
  text: string,
  canon: StoryCanon | null | undefined,
  volumes: PlotLineVolume[],
  volumeIndex: number,
  chapterPosInVolume: number,
  chapterCountInVolume: number
): string[] {
  if (!text) return []
  const segIds = new Set(segmentsForChapter(canon, volumes, volumeIndex, chapterPosInVolume, chapterCountInVolume))
  if (!segIds.size || !canon?.darkLine?.length) return []
  const hits = new Set<string>()
  for (const ev of canon.darkLine) {
    if (!(ev.intersections || []).some(x => segIds.has(x.withSegment))) continue
    for (const marker of blindMarkers(ev.mask?.readerBlind || '')) {
      if (text.includes(marker)) hits.add(marker)
    }
  }
  return [...hits]
}
