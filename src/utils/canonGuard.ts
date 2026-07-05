// 机械校正 v2（洞8 通用化）：每章写完后把正文里"已知 canon 角色被错放到主角父母位"
// 自动替换回权威名。这是全题材通用且可靠的一类。
//
// 明确不做（诚实边界）：凭空编的新名（母亲维拉，维拉不在 canon）无法靠正则可靠检出
// ——中文无空格，"维拉转"分不清名字边界，"三年前走"又会误报，误报会触发昂贵的无谓
// 重写。故此类漂移交给"强注入全角色卡 + 监制审 + 第二批语义校验"，机械层不硬猜。
// 去掉了 v1 的"序列号"专属逻辑（题材无关）。
import { type StoryCanon, findCard, protagonistParents } from './storyCanon'

export interface CanonChange { before: string; after: string; reason: string }

export function correctChapterAgainstCanon(
  text: string,
  canon: StoryCanon
): { corrected: string; changes: CanonChange[] } {
  let out = text
  const changes: CanonChange[] = []

  const parents = protagonistParents(canon)
  if (!parents.mother && !parents.father) return { corrected: out, changes }

  // 已知 canon 名（卡名+别名）——只对"已知角色被错放父母位"动手，精确 alternation，不猜边界
  const known = new Set<string>()
  for (const c of canon.cards) {
    if (c.name) known.add(c.name)
    for (const a of c.aliases || []) if (a) known.add(a)
  }
  const namesAlt = [...known].map(escapeRe).sort((a, b) => b.length - a.length).join('|')
  if (!namesAlt) return { corrected: out, changes }

  const roles: Array<[string, string | undefined]> = [
    ['母亲|妈', parents.mother],
    ['父亲|爸', parents.father]
  ]
  for (const [roleWords, canonName] of roles) {
    if (!canonName) continue
    const re = new RegExp(`(${roleWords})(${namesAlt})`, 'g')
    out = out.replace(re, (whole, role, name) => {
      if (name === canonName) return whole
      changes.push({ before: `${role}${name}`, after: `${role}${canonName}`, reason: '父母错名（已知角色错位）' })
      return `${role}${canonName}`
    })
  }

  return { corrected: out, changes }
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
