// 指令文件防上轮污染：技能书（agent_skills.json）/agent 记忆等跨书常驻的指令文本，
// 可能残留上一本书的人名/机制名/书名——新书开跑前扫一遍，命中即污染
// （该禁用或重写这条指令，而不是让它顶着旧书专有名词进新书 prompt）。

import type { StoryCanon } from './storyCanon'

/**
 * 扫出指令文本里出现的上一本书专有名词，返回命中清单（去重，按术语表顺序）。
 * 空术语表 = 无锚可验，直接返回空（新书第一本书没有"上一本"）。
 */
export function scanInstructionPollution(instructionText: string, prevBookTerms: string[]): string[] {
  const text = (instructionText || '').toLowerCase()
  if (!text || !prevBookTerms || prevBookTerms.length === 0) return []
  const hits: string[] = []
  for (const raw of prevBookTerms) {
    const term = (raw || '').trim()
    // 单字词误报太多（"炎""雪"满街都是），专有名词至少两字才纳入扫描
    if (term.length < 2) continue
    if (text.includes(term.toLowerCase()) && !hits.includes(term)) hits.push(term)
  }
  return hits
}

/**
 * 从上一本书的 canon 提取专有名词术语表：书名 + 主角 + 角色卡名/别名 + 花名册。
 * 在清空旧 canon 之前调用（一旦清掉就没有"上一本"可对了）。
 */
export function collectCanonTerms(canon: StoryCanon | null | undefined, bookTitle?: string): string[] {
  if (!canon) return []
  const terms: string[] = []
  const push = (s?: string) => {
    const t = (s || '').trim()
    if (t && !terms.includes(t)) terms.push(t)
  }
  push(bookTitle)
  push(canon.protagonist)
  for (const card of canon.cards || []) {
    push(card?.name)
    for (const alias of card?.aliases || []) push(alias)
  }
  for (const entry of canon.roster || []) push(entry?.name)
  return terms
}
