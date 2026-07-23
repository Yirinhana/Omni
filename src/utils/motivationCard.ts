// 登场人物动机卡（三层反推架构·章层）：史官写每章时注入。
// 按 key_characters 从 canon.cards 匹配角色卡，渲染 want/need/fear + 信息差（只有TA知道的秘密）。
// 数据全部来自运行时 canon，通用化（不含任何具体书名/人名/谜底）。
import { findCard, type StoryCanon } from './storyCanon'

/**
 * 渲染登场人物动机卡块。characterNames 为登场/关键角色名（正式名或别名均可）。
 * 写作侧默认不暴露 secret；只有全知审计侧可显式开启。
 */
export function buildMotivationBlock(
  canon: StoryCanon | null | undefined,
  characterNames: string[],
  opts: { includeSecrets?: boolean } = {}
): string {
  if (!canon?.cards?.length || !characterNames?.length) return ''
  const seen = new Set<string>()
  const blocks: string[] = []
  for (const rawName of characterNames) {
    const card = findCard(canon, rawName)
    if (!card || seen.has(card.name)) continue
    seen.add(card.name)
    const lines: string[] = []
    if (card.want) lines.push(`  表层想要：${card.want}`)
    if (card.need) lines.push(`  深层动机：${card.need}`)
    if (card.fear) lines.push(`  最怕失去：${card.fear}`)
    if (card.arc) lines.push(`  结局方向：${card.arc}`)
    // 信息差：角色自己掌握的幕后真相，其他登场人物与读者未必知道——写对手戏时的张力来源
    if (opts.includeSecrets && card.secret) lines.push(`  只有TA知道（他人/读者未必知道）：${card.secret}`)
    if (lines.length) blocks.push(`- ${card.name}\n${lines.join('\n')}`)
  }
  if (!blocks.length) return ''
  return `【登场人物动机卡（行为必须服务动机，不许为剧情打工）】\n${blocks.join('\n')}`
}
