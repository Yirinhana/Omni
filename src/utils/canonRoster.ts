// 把 canon 的角色卡渲染成给普通用户看的"人物一览"——名/身份/一句话动机/与主角关系。
import type { StoryCanon } from './storyCanon'

export function canonToRosterText(canon: StoryCanon | null | undefined): string {
  if (!canon || !canon.cards?.length) return '（还没有人物——设定定稿后这里会列出全书角色）'
  const protagonist = canon.protagonist
  return canon.cards.map(c => {
    const isLead = c.name === protagonist
    const role = c.role === 'major' ? '主要角色' : '次要角色'
    const identity = [c.gender, c.race, ...Object.values(c.attributes || {})].filter(Boolean).join(' · ')
    const motive = c.motivation?.core || ''
    let rel = ''
    if (!isLead) {
      const toLead = (c.relationships || []).find(r => r.who === protagonist)
      if (toLead) rel = `与主角：${toLead.as}`
      else if (c.relationships?.[0]) rel = `关系：${c.relationships[0].as}（${c.relationships[0].who}）`
    }
    return [
      `【${c.name}】${role}${isLead ? ' · 主角' : ''}`,
      identity ? `  身份：${identity}` : '',
      motive ? `  动机：${motive}` : '',
      rel ? `  ${rel}` : ''
    ].filter(Boolean).join('\n')
  }).join('\n\n')
}
