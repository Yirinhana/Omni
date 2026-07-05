# 故事 Canon（权威事实层·核心地基）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 给 Omni 自动模式加一层"故事 Canon"权威事实层，让家谱/角色身份/序列号/动机/反派计划从开局定死、全书注入并机械校正，根治系统性身份漂移。

**Architecture:** 新增 `story_canon.json` 共享文件（pinned 前置定稿 + ledger 只增台账）。两个纯函数模块（`storyCanon.ts` 类型与格式化、`canonGuard.ts` 机械校正）带 vitest。世界构建师扩权产出 pinned，监制（Auditor_Prime）审表，档案师追加 ledger，规划层/写作层注入 canon，每章后 canonGuard 校正；可选评审闸门 + 定向章节重生成。

**Tech Stack:** Vue 3 + TypeScript composable / vitest / Tauri 2。依据 spec：`docs/superpowers/specs/2026-07-05-story-canon-design.md`。

## Global Constraints

- 本机 **npm/npx 坏了**：类型检查 `& "node_modules/.bin/vue-tsc.cmd" --noEmit`；测试 `& "node_modules/.bin/vitest.cmd" run <file>`；构建 `& "node_modules/.bin/vite.cmd" build` + `cargo build --release --manifest-path src-tauri/Cargo.toml`。
- IPC 必须走 `@/api/ipc`；写盘走 `writeSharedFile`；读盘 `readSharedFile`。**本层不需要新 Rust 命令**（story_canon.json 是普通共享文件）。
- `src/utils/` 下纯函数**必须**带同名 `.spec.ts`（vitest）。LLM 相关逻辑不单测。
- 颜色只用 CSS 变量（`var(--paper)` 等），不硬编码 hex；新文件不加 emoji。
- commit 用 conventional 前缀，body 说 why，尾 `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`。**PowerShell 提交中文消息用 `git commit -F 文件`**（ASCII 双引号会拆参）。**绝不 git push**。
- 改完可 `taskkill //IM omni-factory.exe //F` → vite build → cargo build --release → 启动新 exe（用户已授权）。
- 序列题材设定：`序列N` 是"途径类型"，**不同角色可共享同一号**（正常）；但**同一角色只能有一个号**。

## 侦察结论（2026-07-05，计划依据）

- `useAutoNovel.ts` 关键函数行号（含本会话既有改动）：`buildBibleFromSeed`:314、`buildChronicerUserPrompt`:492、`callVolumeExpansion`:619、`callArchivist`:681、`callChronicler`:724、`useAutoNovel()`:1244、`start`:1278、`resume`:1315。
- 现有可复用：`extractJsonFromText`（`utils/sceneAuditParser.ts`，宽容 JSON 抽取）、`filterThinkingContent`（`utils/productionParsers.ts`）、`writeSharedFile`/`readSharedFile`（`@/api/ipc`）、`streamClient.invokeStream(role, req, timeoutMs, workspace)`。
- 档案师用 `Auditor_Prime` 角色；监制也复用 `Auditor_Prime`。
- 状态类型 `AutoNovelState`、`AutoPhase`、`createInitialState()` 在文件上部；`useAutoNovel()` 末尾 `return { ... }` 暴露 API 给 `AutoNovel.vue`。

---

### Task 1: `storyCanon.ts` — canon 类型 + 纯函数（带测）

**Files:**
- Create: `src/utils/storyCanon.ts`
- Test: `src/utils/storyCanon.spec.ts`

**Interfaces:**
- Produces:
  - 类型 `StoryCanon / CanonPinned / CanonCharacter / CanonFamilyTree / CanonSequence / CanonVillainPlan / CanonMystery / LedgerEntry`
  - `createEmptyCanon(): StoryCanon`
  - `findCanonCharacter(canon: StoryCanon, name: string): CanonCharacter | undefined`（按 name 或 aliases 命中）
  - `appendLedger(canon: StoryCanon, entry: LedgerEntry): StoryCanon`（不可变追加 + 去重）
  - `deadSubjects(canon: StoryCanon): string[]`（ledger 里 type==='death' 的 subject 列表）
  - `formatCanonForPrompt(canon: StoryCanon): string`（紧凑文本，供 prompt 注入）

- [ ] **Step 1: 写失败测试**

```ts
// src/utils/storyCanon.spec.ts
import { describe, it, expect } from 'vitest'
import {
  createEmptyCanon, findCanonCharacter, appendLedger, deadSubjects, formatCanonForPrompt,
  type StoryCanon
} from './storyCanon'

function sample(): StoryCanon {
  const c = createEmptyCanon()
  c.pinned.familyTree.protagonist = '洛娅'
  c.pinned.familyTree.mother = { name: '索菲亚·克洛诺斯', note: '计划设计者' }
  c.pinned.characters.push({
    name: '厄瑞斯·断罪', aliases: ['厄瑞斯'],
    sequence: { number: 9, title: '审判之眼', faction: '教会' },
    relationships: [{ who: '洛娅', as: '兄长' }],
    motivation: '追猎洛娅十年', secret: '零九号'
  })
  return c
}

describe('createEmptyCanon', () => {
  it('给出合法空壳', () => {
    const c = createEmptyCanon()
    expect(c.version).toBe(1)
    expect(c.pinned.characters).toEqual([])
    expect(c.ledger).toEqual([])
  })
})

describe('findCanonCharacter', () => {
  it('按正式名命中', () => {
    expect(findCanonCharacter(sample(), '厄瑞斯·断罪')?.sequence?.number).toBe(9)
  })
  it('按别名命中', () => {
    expect(findCanonCharacter(sample(), '厄瑞斯')?.name).toBe('厄瑞斯·断罪')
  })
  it('未命中返回 undefined', () => {
    expect(findCanonCharacter(sample(), '不存在')).toBeUndefined()
  })
})

describe('appendLedger', () => {
  it('不可变追加', () => {
    const c = sample()
    const c2 = appendLedger(c, { chapter: 545, type: 'death', subject: '塞莉娅', fact: '被掳走' })
    expect(c.ledger).toHaveLength(0)      // 原对象不变
    expect(c2.ledger).toHaveLength(1)
  })
  it('同 subject+type+chapter 去重', () => {
    let c = sample()
    c = appendLedger(c, { chapter: 545, type: 'death', subject: '塞莉娅', fact: 'x' })
    c = appendLedger(c, { chapter: 545, type: 'death', subject: '塞莉娅', fact: 'y' })
    expect(c.ledger).toHaveLength(1)
  })
})

describe('deadSubjects', () => {
  it('列出所有死亡 subject', () => {
    let c = sample()
    c = appendLedger(c, { chapter: 545, type: 'death', subject: '塞莉娅', fact: 'x' })
    c = appendLedger(c, { chapter: 200, type: 'item', subject: '硬币', fact: 'y' })
    expect(deadSubjects(c)).toEqual(['塞莉娅'])
  })
})

describe('formatCanonForPrompt', () => {
  it('含家谱母名、角色序列号、动机', () => {
    const t = formatCanonForPrompt(sample())
    expect(t).toContain('索菲亚·克洛诺斯')
    expect(t).toContain('序列9')
    expect(t).toContain('追猎洛娅十年')
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/storyCanon.spec.ts`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 最小实现**

```ts
// src/utils/storyCanon.ts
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
```

- [ ] **Step 4: 跑测试确认通过**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/storyCanon.spec.ts`
Expected: PASS（约 9 tests）

- [ ] **Step 5: 提交**

```bash
git add src/utils/storyCanon.ts src/utils/storyCanon.spec.ts
git commit -F <msg>   # feat(canon): story canon types + pure helpers
```

---

### Task 2: `canonGuard.ts` — 机械校正（带测）

**Files:**
- Create: `src/utils/canonGuard.ts`
- Test: `src/utils/canonGuard.spec.ts`

**Interfaces:**
- Consumes: Task 1 的 `StoryCanon / findCanonCharacter`
- Produces: `correctChapterAgainstCanon(text: string, canon: StoryCanon): { corrected: string; changes: Array<{ before: string; after: string; reason: string }> }`

- [ ] **Step 1: 写失败测试**

```ts
// src/utils/canonGuard.spec.ts
import { describe, it, expect } from 'vitest'
import { correctChapterAgainstCanon } from './canonGuard'
import { createEmptyCanon, type StoryCanon } from './storyCanon'

function canon(): StoryCanon {
  const c = createEmptyCanon()
  c.pinned.familyTree.protagonist = '洛娅'
  c.pinned.familyTree.mother = { name: '索菲亚' }
  c.pinned.characters.push({
    name: '厄瑞斯', aliases: [], sequence: { number: 9, title: '审判之眼', faction: '教会' },
    relationships: [], motivation: 'x'
  })
  return c
}

describe('correctChapterAgainstCanon', () => {
  it('关系语境错名 → 替换为 canon 母名', () => {
    const r = correctChapterAgainstCanon('她的母亲赫拉站在门口。', canon())
    expect(r.corrected).toBe('她的母亲索菲亚站在门口。')
    expect(r.changes).toHaveLength(1)
  })
  it('已是 canon 母名 → 不改', () => {
    const r = correctChapterAgainstCanon('她的母亲索菲亚站在门口。', canon())
    expect(r.corrected).toBe('她的母亲索菲亚站在门口。')
    expect(r.changes).toHaveLength(0)
  })
  it('角色配错序列号 → 替换回 canon 号', () => {
    const r = correctChapterAgainstCanon('厄瑞斯，序列13，抬起手。', canon())
    expect(r.corrected).toContain('厄瑞斯，序列9')
    expect(r.changes).toHaveLength(1)
  })
  it('角色配对的序列号 → 不改', () => {
    const r = correctChapterAgainstCanon('厄瑞斯，序列9，抬起手。', canon())
    expect(r.changes).toHaveLength(0)
  })
  it('无 canon 母亲/角色时安全返回原文', () => {
    const r = correctChapterAgainstCanon('随便一句话。', createEmptyCanon())
    expect(r.corrected).toBe('随便一句话。')
    expect(r.changes).toHaveLength(0)
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/canonGuard.spec.ts`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 最小实现**

```ts
// src/utils/canonGuard.ts
import { type StoryCanon, findCanonCharacter } from './storyCanon'

export interface CanonChange { before: string; after: string; reason: string }

// 中文名字：2-4 个汉字（含·分隔的复姓名取首段用于匹配这里从简，只匹配连续汉字段）
const NAME = '[\\u4e00-\\u9fa5]{2,4}'

export function correctChapterAgainstCanon(
  text: string,
  canon: StoryCanon
): { corrected: string; changes: CanonChange[] } {
  let out = text
  const changes: CanonChange[] = []

  // 1) 关系语境错名：母亲/父亲/妈/爹 紧邻一个人名，但 != canon 名 且不是别名 → 替换
  const roles: Array<[RegExp, { name: string } | undefined]> = [
    [new RegExp(`(母亲|妈)(${NAME})`, 'g'), canon.pinned.familyTree.mother],
    [new RegExp(`(父亲|爹)(${NAME})`, 'g'), canon.pinned.familyTree.father]
  ]
  for (const [re, member] of roles) {
    if (!member) continue
    out = out.replace(re, (whole, role, name) => {
      if (name === member.name) return whole
      // name 恰好是别的 canon 角色名则不动（可能真是别人的母亲）
      if (findCanonCharacter(canon, name)) return whole
      changes.push({ before: `${role}${name}`, after: `${role}${member.name}`, reason: '关系错名' })
      return `${role}${member.name}`
    })
  }

  // 2) 角色配错序列号：canon角色名 紧邻 序列N，N != canon 号 → 替换 N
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
```

- [ ] **Step 4: 跑测试确认通过**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/canonGuard.spec.ts`
Expected: PASS（5 tests）

- [ ] **Step 5: 提交**

```bash
git add src/utils/canonGuard.ts src/utils/canonGuard.spec.ts
git commit -F <msg>   # feat(canon): mechanical canon corrector
```

---

### Task 3: canon prompts（世界构建师 canon 段 + 监制审表）

**Files:**
- Create: `src/prompts/agents/canon.ts`

**Interfaces:**
- Produces:
  - `buildCanonSystemPrompt(): string`（要求 LLM 从种子产出 pinned canon 的严格 JSON）
  - `buildCanonUserPrompt(opts: { seedSentence: string; genre: string; tone: string; themes: string; targetChapters: number; bible: string }): string`
  - `buildCanonReviewSystemPrompt(): string`（监制审表：检内部一致性 + 动机合理性，输出问题清单 JSON）
  - `buildCanonReviewUserPrompt(canonJson: string): string`

**说明**：纯字符串 builder，§5.5 不单测。

- [ ] **Step 1: 实现 prompts**

```ts
// src/prompts/agents/canon.ts
export function buildCanonSystemPrompt(): string {
  return `你是长篇小说的总设定师。从一句话种子出发，把承重的幕后设定一次性定死，供全书 800 章反复揭示（而非每卷重编）。
输出：严格 JSON 对象，禁止 markdown 代码块，直接以 { 开头。schema：
{
  "familyTree": { "protagonist": "主角全名", "mother": {"name":"唯一母名","note":"一句话"}, "father": {"name":"","note":""}, "relations":[{"who":"角色名","toProtagonist":"关系","note":""}] },
  "characters": [ { "name":"唯一正式名", "aliases":["别名"], "sequence":{"number":27,"title":"称号","faction":"阵营"}, "relationships":[{"who":"洛娅","as":"兄长"}], "motivation":"核心目标/执念，一句话", "secret":"幕后真相" } ],
  "villainPlan": { "who":"反派", "truePlan":"唯一真实计划", "publicCover":"对外伪装说法" },
  "mysteries": [ {"question":"核心谜题","answer":"既定答案","revealBy":"约第X卷"} ],
  "endingDirection": "结局走向一段话"
}
硬规矩：
- 每个角色只有一个 name、一个 sequence.number（序列号是途径类型、不同角色可共享，但同一角色不许多号）。
- 家谱每个亲缘位置只有一个名字。母亲/父亲的名字一旦定下，全书不许改。
- villainPlan.truePlan 唯一，不许后文震荡。
- 覆盖种子里点名的主要角色 + 主角的父母/关键血缘。`
}

export function buildCanonUserPrompt(opts: {
  seedSentence: string; genre: string; tone: string; themes: string; targetChapters: number; bible: string
}): string {
  return `种子：${opts.seedSentence}
题材：${opts.genre} · 基调：${opts.tone} · 主题：${opts.themes} · 目标章数：${opts.targetChapters}
${opts.bible ? `已有设定圣经参考：\n${opts.bible}\n` : ''}
请产出符合 schema 的 pinned canon JSON。`
}

export function buildCanonReviewSystemPrompt(): string {
  return `你是监制，审校故事 canon 表的内部一致性与动机合理性。只看给你的表，不写正文。
检查：
1. 一致性：家谱每个亲缘位置是否唯一；characters 里 name/序列号有无冲突或重复错配；relationships 是否互相打架（A 说 B 是弟弟、B 说 A 是父亲）。
2. 动机合理性：每个角色 motivation 是否自洽、是否与其 faction/relationships/villainPlan 冲突（例：一个"暗中保护主角"的人却属于"要杀主角的阵营"）。
3. 反派计划：villainPlan.truePlan 是否唯一且不与各角色动机打架。
输出：严格 JSON，禁止 markdown。schema：{ "ok": true|false, "issues": [ {"severity":"高|中|低","where":"涉及字段/角色","problem":"一句话","fix":"建议改法"} ] }`
}

export function buildCanonReviewUserPrompt(canonJson: string): string {
  return `待审 canon 表：\n${canonJson}\n\n请输出问题清单 JSON。`
}
```

- [ ] **Step 2: 类型检查 + 提交**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit`
Expected: 通过

```bash
git add src/prompts/agents/canon.ts
git commit -F <msg>   # feat(canon): worldbuilder canon + auditor review prompts
```

---

### Task 4: 状态接线 —— canon 存盘 + state 字段 + 新 phase

**Files:**
- Modify: `src/composables/useAutoNovel.ts`（`AutoPhase` 类型、`AutoNovelState`、`createInitialState`）

**Interfaces:**
- Consumes: Task 1 类型
- Produces: `state.value.canon: StoryCanon | null`；新 `AutoPhase = 'building-canon' | 'reviewing-canon' | 'awaiting-canon-review'`；常量 `CANON_FILE = 'story_canon.json'`

- [ ] **Step 1: 顶部 import + 常量**

在 import 区加：
```ts
import { createEmptyCanon, formatCanonForPrompt, findCanonCharacter, appendLedger, deadSubjects, type StoryCanon, type CanonCharacter, type LedgerEntry } from '@/utils/storyCanon'
import { correctChapterAgainstCanon } from '@/utils/canonGuard'
import { buildCanonSystemPrompt, buildCanonUserPrompt, buildCanonReviewSystemPrompt, buildCanonReviewUserPrompt } from '@/prompts/agents/canon'
```
在 `AUTO_STATE_FILE` 常量旁加：
```ts
export const CANON_FILE = 'story_canon.json'
```

- [ ] **Step 2: 扩 `AutoPhase`**

```ts
  | 'building-canon'          // ★ 前置定稿 canon 生成中
  | 'awaiting-canon-review'   // ★ 评审闸门：等用户过目 canon
```

- [ ] **Step 3: `AutoNovelState` 加字段 + `createInitialState` 加默认**

`AutoNovelState` 接口加：
```ts
  canon: StoryCanon | null
  reviewCanon: boolean   // 起手表单开关：写正文前先看故事圣经
```
`createInitialState()` return 里加：
```ts
    canon: null,
    reviewCanon: false,
```

- [ ] **Step 4: 类型检查 + 提交**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit`
Expected: 通过

```bash
git add src/composables/useAutoNovel.ts
git commit -F <msg>   # feat(canon): state fields + phases for canon layer
```

---

### Task 5: 世界构建师产 canon + 监制审表 + 存盘

**Files:**
- Modify: `src/composables/useAutoNovel.ts`（新增 `buildStoryCanon` / `reviewStoryCanon`，在 `runPipeline` 的 bible 之后调用）

**Interfaces:**
- Consumes: Task 3 prompts、`streamClient`、`extractJsonFromText`、`filterThinkingContent`、`writeSharedFile`
- Produces: `state.value.canon` 被填充并写 `story_canon.json`

- [ ] **Step 1: 新增 `buildStoryCanon`（放在 `buildBibleFromSeed` 附近）**

```ts
async function buildStoryCanon(seed: AutoNovelSeed, bibleText: string): Promise<StoryCanon> {
  streamClient.reset()
  const result = await streamClient.invokeStream('Architect', {
    system: buildCanonSystemPrompt(),
    messages: [{ role: 'user', content: buildCanonUserPrompt({
      seedSentence: seed.seedSentence, genre: seed.genre, tone: seed.tone,
      themes: seed.themes.join('、') || '无', targetChapters: seed.targetChapters, bible: bibleText
    }) }],
    temperature: 0.7, maxTokens: 16384
  }, 300_000, 'auto-canon')
  if (!result.success) throw new Error(`故事 canon 生成失败：${result.error || '未知错误'}`)
  const parsed = extractJsonFromText(filterThinkingContent(result.content)) as any
  if (!parsed || typeof parsed !== 'object' || !parsed.familyTree) {
    throw new Error(`canon 输出无法解析：${filterThinkingContent(result.content).slice(0, 160)}…`)
  }
  const canon = createEmptyCanon()
  canon.pinned.familyTree = {
    protagonist: String(parsed.familyTree.protagonist || seed.title || '主角'),
    mother: parsed.familyTree.mother?.name ? { name: String(parsed.familyTree.mother.name), note: String(parsed.familyTree.mother.note || '') } : undefined,
    father: parsed.familyTree.father?.name ? { name: String(parsed.familyTree.father.name), note: String(parsed.familyTree.father.note || '') } : undefined,
    relations: Array.isArray(parsed.familyTree.relations) ? parsed.familyTree.relations.map((r: any) => ({ who: String(r.who || ''), toProtagonist: String(r.toProtagonist || ''), note: String(r.note || '') })).filter((r: any) => r.who) : []
  }
  canon.pinned.characters = Array.isArray(parsed.characters) ? parsed.characters.map((c: any) => ({
    name: String(c.name || '').trim(), aliases: Array.isArray(c.aliases) ? c.aliases.map(String) : [],
    sequence: c.sequence && c.sequence.number != null ? { number: Number(c.sequence.number), title: String(c.sequence.title || ''), faction: String(c.sequence.faction || '') } : undefined,
    relationships: Array.isArray(c.relationships) ? c.relationships.map((r: any) => ({ who: String(r.who || ''), as: String(r.as || '') })).filter((r: any) => r.who) : [],
    motivation: String(c.motivation || ''), secret: c.secret ? String(c.secret) : undefined
  })).filter((c: any) => c.name) : []
  if (parsed.villainPlan?.truePlan) canon.pinned.villainPlan = { who: String(parsed.villainPlan.who || ''), truePlan: String(parsed.villainPlan.truePlan), publicCover: parsed.villainPlan.publicCover ? String(parsed.villainPlan.publicCover) : undefined }
  canon.pinned.mysteries = Array.isArray(parsed.mysteries) ? parsed.mysteries.map((m: any) => ({ question: String(m.question || ''), answer: String(m.answer || ''), revealBy: m.revealBy ? String(m.revealBy) : undefined })).filter((m: any) => m.question) : []
  canon.pinned.endingDirection = String(parsed.endingDirection || '')
  canon.updatedAt = new Date().toISOString()
  return canon
}
```

- [ ] **Step 2: 新增 `reviewStoryCanon`（监制审表，失败不致命）**

```ts
async function reviewStoryCanon(canon: StoryCanon): Promise<{ ok: boolean; issues: any[] }> {
  try {
    streamClient.reset()
    const r = await streamClient.invokeStream('Auditor_Prime', {
      system: buildCanonReviewSystemPrompt(),
      messages: [{ role: 'user', content: buildCanonReviewUserPrompt(JSON.stringify(canon.pinned, null, 2)) }],
      temperature: 0.2, maxTokens: 4096
    }, 120_000, 'auto-canon-review')
    if (!r.success) return { ok: true, issues: [] }
    const parsed = extractJsonFromText(filterThinkingContent(r.content)) as any
    if (!parsed || typeof parsed !== 'object') return { ok: true, issues: [] }
    return { ok: parsed.ok !== false, issues: Array.isArray(parsed.issues) ? parsed.issues : [] }
  } catch { return { ok: true, issues: [] } }
}
```

- [ ] **Step 3: 在 `runPipeline` 的 bible 阶段之后接线**

在 bible 生成成功之后、大纲阶段之前插入：
```ts
    // Phase 0.5: 前置定稿 story canon（长篇必做；短篇也做但失败降级）
    if (!state.value.canon) {
      state.value.phase = 'building-canon'
      await persistState()
      pushLog('总设定师：前置定稿故事 canon（家谱/角色/动机/反派计划）…')
      try {
        let canon = await buildStoryCanon(seed, bibleText)
        const review = await reviewStoryCanon(canon)
        if (review.issues.length) pushLog(`监制审表发现 ${review.issues.length} 处：${review.issues.slice(0,3).map((i:any)=>i.problem).join('；')}`)
        state.value.canon = canon
        await writeSharedFile(CANON_FILE, JSON.stringify(canon, null, 2))
        pushLog(`故事 canon 已定稿：${canon.pinned.characters.length} 角色、家谱母=${canon.pinned.familyTree.mother?.name || '未定'}`)
        await persistState()
      } catch (e: any) {
        if (state.value.mode === 'long') throw new Error(`故事 canon 失败（长篇不允许无 canon）：${e?.message || e}`)
        pushLog(`故事 canon 失败：${e?.message || e}（短篇降级：无 canon 继续）`)
      }
    }
```

- [ ] **Step 4: 类型检查 + 提交**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit`

```bash
git add src/composables/useAutoNovel.ts
git commit -F <msg>   # feat(canon): worldbuilder produces canon + auditor review
```

---

### Task 6: 注入规划层 + 写作层

**Files:**
- Modify: `src/composables/useAutoNovel.ts`（`callVolumeArchitect` / `callVolumeExpansion` / `buildChronicerUserPrompt` / `callChronicler`）

**Interfaces:**
- Consumes: `state.value.canon`、`formatCanonForPrompt`、`deadSubjects`
- Produces: canon 文本进入规划与写作 prompt

- [ ] **Step 1: 卷纲/卷展开注入**

在 `callVolumeArchitect` 与 `callVolumeExpansion` 组 user prompt 时，把 `state.value.canon ? formatCanonForPrompt(state.value.canon) : ''` 拼进内容，前缀：
```
【故事 CANON·全书唯一权威，规划必须一致，不得给主角另起父母名、不得规划去找已死角色】
<canon 文本>
```
（在这两个函数里读 `state.value.canon`；若为 null 则不加。）

- [ ] **Step 2: 史官注入（`buildChronicerUserPrompt` 增参）**

给 `buildChronicerUserPrompt` 增一个可选参数 `canonText?: string`，在 `【作品设定】` 前插入：
```ts
  const canonBlock = canonText
    ? `【故事 CANON·名字与序列号唯一，禁止另造别名或改序列号】\n${canonText}\n`
    : ''
```
并在返回模板里加入 `${canonBlock}`。`callChronicler` 调用它时传 `state.value.canon ? formatCanonForPrompt(state.value.canon) : undefined`。

- [ ] **Step 3: 类型检查 + 提交**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit`

```bash
git add src/composables/useAutoNovel.ts
git commit -F <msg>   # feat(canon): inject canon into planning + writing layers
```

---

### Task 7: 档案师追加 ledger + 每章 canonGuard 校正

**Files:**
- Modify: `src/composables/useAutoNovel.ts`（`callArchivist` 或其调用点、章循环写入后）

**Interfaces:**
- Consumes: `appendLedger`、`correctChapterAgainstCanon`、`writeSharedFile(CANON_FILE)`
- Produces: 每章写入后 canon.ledger 增长、章正文被机械校正

- [ ] **Step 1: canonGuard 校正（章写入 state 之前）**

在章循环里 `written` 成功、组装 `finished` 章对象之前插入：
```ts
        if (state.value.canon) {
          const fix = correctChapterAgainstCanon(written.body, state.value.canon)
          if (fix.changes.length) {
            written.body = fix.corrected
            pushLog(`canonGuard 校正第 ${i + 1} 章 ${fix.changes.length} 处：${fix.changes.slice(0,3).map(c=>`${c.before}→${c.after}`).join('；')}`)
          }
        }
```

- [ ] **Step 2: 档案师后追加 ledger（长篇 archivist 块内）**

在档案师成功更新 `worldState` 之后，从档案师输出或本章简单提取死亡/物品事件追加 ledger。最小实现：档案师 prompt 已产 world_state；此处对本章正文做一次轻量死亡检测追加：
```ts
        if (state.value.canon) {
          const deathHit = written.body.match(/([一-龥]{2,4})(已死|死了|的尸体|阵亡|牺牲了|完全崩解)/)
          if (deathHit && findCanonCharacter(state.value.canon, deathHit[1])) {
            state.value.canon = appendLedger(state.value.canon, { chapter: i + 1, type: 'death', subject: deathHit[1], fact: deathHit[0], irreversible: true })
            await writeSharedFile(CANON_FILE, JSON.stringify(state.value.canon, null, 2))
          }
        }
```

- [ ] **Step 3: 类型检查 + 全量测试 + 提交**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit; if ($?) { & "node_modules/.bin/vitest.cmd" run }`

```bash
git add src/composables/useAutoNovel.ts
git commit -F <msg>   # feat(canon): archivist ledger append + per-chapter canonGuard
```

---

### Task 8: 可选评审闸门（UI）

**Files:**
- Modify: `src/composables/useAutoNovel.ts`（Task 5 的 canon 阶段后按 `reviewCanon` 决定是否停）、`src/views/AutoNovel.vue`（开关 + 评审卡 + `approveCanon` 动作）

**Interfaces:**
- Consumes: `state.value.reviewCanon`、`state.value.canon`
- Produces: `awaiting-canon-review` phase 的 UI；`useAutoNovel` 暴露 `approveCanon()`

- [ ] **Step 1: 管线在 canon 定稿后按开关停下**

Task 5 Step 3 的块末尾（canon 存盘后）加：
```ts
        if (state.value.reviewCanon) {
          state.value.phase = 'awaiting-canon-review'
          await persistState()
          running = false
          return   // 等用户 approveCanon() 再续跑
        }
```

- [ ] **Step 2: `useAutoNovel` 暴露 `approveCanon` + start 传 reviewCanon**

`start()` 的 state 组装里加 `reviewCanon: options?.reviewCanon ?? false`（并给 `start` 的 options 类型加 `reviewCanon?: boolean`）。新增并 return：
```ts
  async function approveCanon() {
    if (state.value.phase !== 'awaiting-canon-review') return
    await writeSharedFile(CANON_FILE, JSON.stringify(state.value.canon, null, 2))
    state.value.phase = 'writing-chapters'
    await persistState()
    void runPipeline()
  }
```
`canResume` 计算里把 `awaiting-canon-review` 也视作可续（或单独走 approveCanon）。

- [ ] **Step 3: `AutoNovel.vue` 起手表单开关**

在 `autoBuildBible` 选项旁加：
```html
<label class="opt-check"><input type="checkbox" v-model="reviewCanon" />
  <span><strong>写正文前先看故事圣经</strong><em>生成家谱/角色/反派计划后停下让你过目改，确认再开写。</em></span></label>
```
`onStart` 的 `auto.start(seed, { autoBuildBible..., reviewCanon: reviewCanon.value })`。

- [ ] **Step 4: `AutoNovel.vue` 评审卡**

加一段 `v-else-if="phase === 'awaiting-canon-review'"` 的卡片，展示 `state.canon.pinned`（家谱母/父、角色卡名+序列+动机、反派计划、谜底），按钮"确认，开始写正文" → `auto.approveCanon()`，"重来" → `onReset`。样式用主题变量。

- [ ] **Step 5: 类型检查 + 提交**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit`

```bash
git add src/composables/useAutoNovel.ts src/views/AutoNovel.vue
git commit -F <msg>   # feat(canon): optional canon review gate UI
```

---

### Task 9: 定向章节重生成 + 续跑补占位章

**Files:**
- Modify: `src/composables/useAutoNovel.ts`（`regenerateChapter`、续跑扫占位章）、`src/views/AutoNovel.vue`（重写本章按钮）

**Interfaces:**
- Consumes: `callChronicler`、`state.value.canon`、`mirrorToPublishingState`
- Produces: `useAutoNovel` 暴露 `regenerateChapter(index: number)`

- [ ] **Step 1: `regenerateChapter`**

```ts
  async function regenerateChapter(index: number) {
    const st = state.value
    if (running.value || index < 0 || index >= st.chapters.length || !st.seed || !st.outline) return
    running.value = true
    try {
      const flat = flattenChapters(st.outline)
      const chap = flat[index]; if (!chap) return
      let actIndex = 0, cum = 0
      for (let a = 0; a < st.outline.acts.length; a++) { if (index < cum + st.outline.acts[a].chapters.length) { actIndex = a; break } cum += st.outline.acts[a].chapters.length }
      const prev = st.chapters.slice(Math.max(0, index - 3), index)
      pushLog(`重写第 ${index + 1} 章…`)
      const written = await callChronicler(chap, st.outline.acts[actIndex], actIndex, st.outline, prev, st.seed.targetWordsPerChapter, undefined, st.seed)
      if (st.canon) { const fix = correctChapterAgainstCanon(written.body, st.canon); written.body = fix.corrected }
      st.chapters[index] = { index, title: chap.title, content: written.body, summary: written.summary, wordCount: written.body.length, writtenAt: new Date().toISOString() }
      st.chapters = [...st.chapters]
      await persistState(); await mirrorToPublishingState()
      pushLog(`第 ${index + 1} 章已重写（${written.body.length} 字）`)
    } catch (e: any) { pushLog(`重写第 ${index + 1} 章失败：${e?.message || e}`) }
    finally { running.value = false }
  }
```
并 return 暴露它。

- [ ] **Step 2: 续跑先补占位章**

`runPipeline` 章循环前，把 `startIndex` 逻辑改为：先找占位章重生成再顺序写。最小实现——在计算 `startIndex` 后加：
```ts
    // 补占位坏章（content 空或摘要标失败）
    for (let k = 0; k < state.value.chapters.length; k++) {
      const c = state.value.chapters[k]
      if ((!c.content || c.summary === '[生成失败]') && state.value.outline) {
        pushLog(`发现占位坏章第 ${k + 1}，重生成`)
        await regenerateChapter(k)
      }
    }
```
（放在 `running.value` 已为 true 的主循环上下文；`regenerateChapter` 自身也置 running，需改为可复用的内部函数 `doRegen` 不重复置标志——实现时把核心抽成 `doRegen(index)` 不动 running，`regenerateChapter` 包一层置 running。）

- [ ] **Step 3: `AutoNovel.vue` 章节列表加"重写本章"按钮**

在进度卡/完成卡的章节 `chapter-mini` 里加按钮 `@click="auto.regenerateChapter(ch.index)"`，占位坏章（`ch.wordCount === 0`）高亮。

- [ ] **Step 4: 类型检查 + 提交**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit`

```bash
git add src/composables/useAutoNovel.ts src/views/AutoNovel.vue
git commit -F <msg>   # feat(canon): targeted chapter regeneration + resume fills placeholders
```

---

### Task 10: 全量校验 + 8 章 mini 冒烟 + 重建

**Files:** 无（验证）

- [ ] **Step 1: 全量检查**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit; if ($?) { & "node_modules/.bin/vitest.cmd" run }`
Expected: vue-tsc 无错；vitest 全绿（新增 storyCanon + canonGuard 约 14 tests）

- [ ] **Step 2: 重建启动**

```powershell
taskkill /IM omni-factory.exe /F
& "node_modules/.bin/vite.cmd" build
cargo build --release --manifest-path src-tauri/Cargo.toml
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9223'
Start-Process 'E:\Omni-Factory-UI\src-tauri\target\release\omni-factory.exe'
```

- [ ] **Step 3: 8 章 mini 冒烟（dev 阈值降到 5，走长篇）**

devtools：`localStorage.setItem('omni.dev.longformThreshold','5')` 刷新；`/auto` 勾"写正文前先看故事圣经"、章数 8。核对：
- [ ] 日志出现"总设定师：前置定稿故事 canon"
- [ ] phase 停在 `awaiting-canon-review`，UI 展示家谱母名/角色卡/反派计划
- [ ] `story_canon.json` 存在，pinned.familyTree.mother.name 有值
- [ ] 点"确认开始写" → 续写；写章日志偶见"canonGuard 校正"
- [ ] 关掉开关重跑一次 → 不停、直接开写
- [ ] 完成卡点某章"重写本章" → 该章内容变化、publishing 同步

---

## Self-Review

- **Spec 覆盖**：§1 canon 结构→Task1；§2 生产者→Task5(worldbuilder)/Task7(archivist)；§3 监制审表→Task5;§4 注入→Task6；§5 canonGuard→Task2+Task7；§6 评审闸门→Task8；§6.5 定向重生成→Task9；§9 文件/测试→Task1/2/3。全覆盖。
- **占位符扫描**：纯函数任务（1/2）含完整 test+impl 代码；LLM 接线任务给出确切插入代码 + 手动冒烟（§5.5 不单测 LLM）。无 TODO/TBD。
- **类型一致**：`StoryCanon/CanonCharacter/LedgerEntry` 在 Task1 定义，Task2/5/6/7 一致消费；`correctChapterAgainstCanon` 返回 `{corrected,changes}` 全程一致；`regenerateChapter(index)` 签名 Task9 定义、Task9 Step2 复用（抽 doRegen 说明已注明）。
- **已知实现注意**：Task9 Step2 的 `regenerateChapter` 与续跑复用需把核心抽 `doRegen(index)`（不置 running），避免二次置标志——已在步骤内注明。
