// 机械校正：每章写完后，把正文里对 canon 实体的"字面错配"直接替换回权威值。
// 只做高置信、强语境的替换（关系错名 / 角色配错序列号），绝不做全局裸替换。
// 语义层的一致性由监制审表（LLM）负责；本模块只管字面，零 LLM 成本。
import { type StoryCanon, findCanonCharacter } from './storyCanon'

export interface CanonChange { before: string; after: string; reason: string }

// 名字惰性捕获 2-4 汉字 + 边界前瞻：名字后必须跟标点/助词/常见动词才收尾，
// 避免把紧跟的动词（"赫拉站在" 的 站）吃进名字。歧义情形（名字后接罕见字）不触发。
const NAME = '[\\u4e00-\\u9fa5]{2,4}?'
const BOUND = '(?=[，。！？、；：…“”\'\'的了是在也和与就都又却站走说看坐握抬转笑点摇望停问喊叫来去]|$)'

export function correctChapterAgainstCanon(
  text: string,
  canon: StoryCanon
): { corrected: string; changes: CanonChange[] } {
  let out = text
  const changes: CanonChange[] = []

  // 1) 关系语境错名：母亲/妈、父亲/爹 紧邻一个人名，但 != canon 名 且不是别的 canon 角色 → 替换
  const roles: Array<[RegExp, { name: string } | undefined]> = [
    [new RegExp(`(母亲|妈)(${NAME})${BOUND}`, 'g'), canon.pinned.familyTree.mother],
    [new RegExp(`(父亲|爹)(${NAME})${BOUND}`, 'g'), canon.pinned.familyTree.father]
  ]
  for (const [re, member] of roles) {
    if (!member) continue
    out = out.replace(re, (whole, role, name) => {
      if (name === member.name) return whole
      // name 恰好是别的 canon 角色名 → 可能真是别人的母亲，不动
      if (findCanonCharacter(canon, name)) return whole
      changes.push({ before: `${role}${name}`, after: `${role}${member.name}`, reason: '关系错名' })
      return `${role}${member.name}`
    })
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
