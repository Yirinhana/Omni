// 关系图一致性校验（洞9）：关系存在各角色卡内，本模块做结构性兜底——
// 检测同一人被安到互斥性别角色（诺拉又爹又妈）、角色性别与指向它的关系角色矛盾。
// 纯函数，供监制/评审高亮。
import { type StoryCanon, findCard } from './storyCanon'

export interface RelationConflict { subject: string; problem: string }

const FEMALE_ROLES = ['母亲', '妈', '妻子', '姐', '妹', '女儿', '奶奶', '外婆', '姑', '姨', '嫂', '娘']
const MALE_ROLES = ['父亲', '爸', '丈夫', '兄', '弟', '儿子', '爷爷', '外公', '叔', '舅']

function roleGender(as: string): '男' | '女' | null {
  if (FEMALE_ROLES.some(r => as.includes(r))) return '女'
  if (MALE_ROLES.some(r => as.includes(r))) return '男'
  return null
}

export function checkRelationConsistency(canon: StoryCanon): RelationConflict[] {
  const conflicts: RelationConflict[] = []
  // subject 名 → 被指派到的性别集合（来自所有卡里指向它的关系）
  const impliedGender = new Map<string, Set<'男' | '女'>>()
  for (const c of canon.cards) {
    for (const rel of c.relationships || []) {
      const g = roleGender(rel.as)
      if (!g) continue
      const key = (rel.who || '').trim()
      if (!key) continue
      if (!impliedGender.has(key)) impliedGender.set(key, new Set())
      impliedGender.get(key)!.add(g)
    }
  }
  for (const [name, genders] of impliedGender) {
    // 1) 同一人被指派互斥性别角色（又爹又妈）
    if (genders.size > 1) {
      conflicts.push({ subject: name, problem: `被安到互斥性别的关系角色（${[...genders].join('/')}），如又当母亲又当父亲` })
      continue
    }
    // 2) 与该人角色卡自身性别矛盾
    const card = findCard(canon, name)
    if (card?.gender && genders.size === 1 && !genders.has(card.gender as '男' | '女')) {
      conflicts.push({ subject: name, problem: `性别为${card.gender}，却被以${[...genders][0]}性角色称呼` })
    }
  }
  return conflicts
}
