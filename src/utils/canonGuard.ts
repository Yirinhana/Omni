// 机械校正：每章写完后，把正文里对 canon 实体的"字面错配"直接替换回权威值。
// 只做高置信替换：关系语境里把"已知 canon 名"误当母/父的错配、角色配错序列号。
// 关键安全设计：关系错名只在被误用的名字本身是 canon 已知实体名时才替换——
// 用精确名字 alternation，绝不猜名字边界，避免把"母亲最后/父亲三年"这种常见词误替换。
// 语义层一致性由监制审表（LLM）负责；本模块只管字面，零 LLM 成本。
import { type StoryCanon } from './storyCanon'

export interface CanonChange { before: string; after: string; reason: string }

export function correctChapterAgainstCanon(
  text: string,
  canon: StoryCanon
): { corrected: string; changes: CanonChange[] } {
  let out = text
  const changes: CanonChange[] = []

  // 收集所有"已知 canon 名"：角色名+别名、家谱母/父/关系名
  const known = new Set<string>()
  for (const c of canon.pinned.characters) {
    if (c.name) known.add(c.name)
    for (const a of c.aliases || []) if (a) known.add(a)
  }
  const ft = canon.pinned.familyTree
  if (ft.mother?.name) known.add(ft.mother.name)
  if (ft.father?.name) known.add(ft.father.name)
  for (const r of ft.relations || []) if (r.who) known.add(r.who)
  // 长名优先，避免 索菲 抢在 索菲亚 前面
  const namesAlt = [...known].map(escapeRe).sort((a, b) => b.length - a.length).join('|')

  // 1) 关系语境错名：母亲/妈、父亲/爹 后面紧跟一个"已知 canon 名"，但 != 该位置 canon 名 → 替换
  if (namesAlt) {
    const roles: Array<[string, { name: string } | undefined]> = [
      ['母亲|妈', ft.mother],
      ['父亲|爹', ft.father]
    ]
    for (const [roleWords, member] of roles) {
      if (!member) continue
      const re = new RegExp(`(${roleWords})(${namesAlt})`, 'g')
      out = out.replace(re, (whole, role, name) => {
        if (name === member.name) return whole
        changes.push({ before: `${role}${name}`, after: `${role}${member.name}`, reason: '关系错名' })
        return `${role}${member.name}`
      })
    }
  }

  // 2) 角色配错序列号：canon 角色名 紧邻 序列N，N != canon 号 → 替换 N
  for (const ch of canon.pinned.characters) {
    if (!ch.sequence) continue
    const n = ch.sequence.number
    const re = new RegExp(`(${escapeRe(ch.name)}[^。！？\\n]{0,6}【?序列)\\s*(\\d+)`, 'g')
    out = out.replace(re, (whole, prefix, num) => {
      if (Number(num) === n) return whole
      changes.push({ before: `${ch.name}…序列${num}`, after: `${ch.name}…序列${n}`, reason: '序列错号' })
      return `${prefix}${n}`
    })
  }

  return { corrected: out, changes }
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
