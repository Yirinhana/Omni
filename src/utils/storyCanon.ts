// 故事 Canon（权威事实层）类型与纯函数。
// 设计见 docs/superpowers/specs/2026-07-05-story-canon-design.md。
// pinned = 开局前置定稿（家谱/角色/动机/反派计划/谜底），全书唯一权威、基本不变。
// ledger = 只增不删的事实台账（死亡/物品易手/不可逆事件），永不压缩。

export interface CanonSequence { number: number; title: string; faction: string; shared?: boolean }
export interface CanonCharacter {
  name: string
  aliases: string[]
  sequence?: CanonSequence
  relationships: Array<{ who: string; as: string }>
  motivation: string
  secret?: string
}
export interface CanonFamilyMember { name: string; note?: string }
export interface CanonFamilyTree {
  protagonist: string
  mother?: CanonFamilyMember
  father?: CanonFamilyMember
  relations: Array<{ who: string; toProtagonist: string; note?: string }>
}
export interface CanonVillainPlan { who: string; truePlan: string; publicCover?: string }
export interface CanonMystery { question: string; answer: string; revealBy?: string }
export interface CanonPinned {
  familyTree: CanonFamilyTree
  characters: CanonCharacter[]
  villainPlan?: CanonVillainPlan
  mysteries: CanonMystery[]
  endingDirection: string
}
export type LedgerEntryType = 'death' | 'item' | 'event' | 'character'
export interface LedgerEntry { chapter: number; type: LedgerEntryType; subject: string; fact: string; irreversible?: boolean }
export interface StoryCanon { version: number; updatedAt: string; pinned: CanonPinned; ledger: LedgerEntry[] }

export function createEmptyCanon(): StoryCanon {
  return {
    version: 1,
    updatedAt: '',
    pinned: { familyTree: { protagonist: '', relations: [] }, characters: [], mysteries: [], endingDirection: '' },
    ledger: []
  }
}

export function findCanonCharacter(canon: StoryCanon, name: string): CanonCharacter | undefined {
  const n = name.trim()
  return canon.pinned.characters.find(c => c.name === n || (c.aliases || []).includes(n))
}

export function appendLedger(canon: StoryCanon, entry: LedgerEntry): StoryCanon {
  const dup = canon.ledger.some(e => e.subject === entry.subject && e.type === entry.type && e.chapter === entry.chapter)
  if (dup) return canon
  return { ...canon, ledger: [...canon.ledger, entry], updatedAt: new Date().toISOString() }
}

export function deadSubjects(canon: StoryCanon): string[] {
  return canon.ledger.filter(e => e.type === 'death').map(e => e.subject)
}

export function formatCanonForPrompt(canon: StoryCanon): string {
  const p = canon.pinned
  const parts: string[] = []
  const ft = p.familyTree
  const fam: string[] = []
  if (ft.protagonist) fam.push(`主角：${ft.protagonist}`)
  if (ft.mother) fam.push(`母亲：${ft.mother.name}${ft.mother.note ? `（${ft.mother.note}）` : ''}`)
  if (ft.father) fam.push(`父亲：${ft.father.name}${ft.father.note ? `（${ft.father.note}）` : ''}`)
  for (const r of ft.relations) fam.push(`${r.who}：与主角关系=${r.toProtagonist}${r.note ? `（${r.note}）` : ''}`)
  if (fam.length) parts.push('【家谱·唯一权威】\n' + fam.join('\n'))
  if (p.characters.length) {
    const rows = p.characters.map(c => {
      const seq = c.sequence ? `【序列${c.sequence.number}·${c.sequence.title}·${c.sequence.faction}】` : ''
      const rel = c.relationships.map(r => `${r.who}=${r.as}`).join('，')
      return `- ${c.name}${seq} 动机：${c.motivation}${rel ? ` 关系：${rel}` : ''}`
    })
    parts.push('【角色卡·名字与序列号唯一，禁止另造】\n' + rows.join('\n'))
  }
  if (p.villainPlan) parts.push(`【反派真实计划·唯一】\n${p.villainPlan.who}：${p.villainPlan.truePlan}`)
  if (p.mysteries.length) parts.push('【核心谜底·揭示时须一致】\n' + p.mysteries.map(m => `- ${m.question} → ${m.answer}`).join('\n'))
  const dead = deadSubjects(canon)
  if (dead.length) parts.push(`【已死亡（不得复活除非显式安排）】\n${dead.join('、')}`)
  return parts.join('\n\n')
}
