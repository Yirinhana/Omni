// 明暗线剧情架构·期 1：canon 明线书/暗线书的程序校验。
// 设计见 docs/superpowers/specs/2026-07-22-ming-an-lines-and-workbench-plan.md §1.3/§1.6。
// 只报警不阻断——违规列表进日志（"明暗线校验⚠ …"），是否触发修订轮期 3 再定。
// 字段整体缺失（旧 canon）一律跳过，向后兼容；模型给了字段但内容不达标才报。

import type { StoryCanon } from './storyCanon'

/** 去空白归一（模型偶尔只改空格/换行，那也算没区别） */
const norm = (s: string) => (s || '').replace(/\s+/g, '')

/** stateDelta 四维硬结构（与不可逆变量同源） */
const DELTA_KEYS = ['地位', '关系', '能力', '真相'] as const

/**
 * 明暗线校验：
 * 明线——段数≥1；每段四维至少一维实质变化；相邻段 result 与下段 goal 不得逐字相同（弧段链相叠）。
 * 暗线——每条事件至少一个交汇点；withSegment 必须匹配明线段 id；遮罩 readerSees/readerBlind
 *        都必填且不得相同（"可见即全泄"的废话）；truth 不得与 readerSees 逐字相同。
 * 闭环——endingPlan.conditionList 每条至少被一个 servesCondition 覆盖（原文匹配，空白归一）。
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

  return violations
}
