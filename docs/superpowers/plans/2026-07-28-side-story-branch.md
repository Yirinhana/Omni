# 番外与世界线分支 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 一本书完本之后，在精修界面里派生 2-3 章的番外（补白）或 if 线（另一种结局），挂在母书名下，可单独或连同正文导出。

**Architecture:** 两种形态共用一条生成链（发散三候选 → 出章纲 → 史官逐章写 → 文风＋校雠两闸 → 落盘），差别只在候选 prompt 与注入的约束块。纯函数集中在 `src/utils/sideStory.ts`（可单测），流程编排在 `src/composables/useSideStory.ts`，界面独立成 `SideStoryPanel.vue`，不往已 1134 行的 `RefineryControl.vue` 里塞。

**Tech Stack:** TypeScript / Vue 3 `<script setup>` / Vitest / 既有的 `useAgentStream`、`callChronicler`、`normalizeBeatBudget`、`analyzeStyleFingerprint`、`parseConsistencyAudit`、`formatBookForPlatform`。

设计稿：`docs/superpowers/specs/2026-07-28-side-story-branch-design.md`

## Global Constraints

- 本机 npm 损坏：类型检查 `& "node_modules/.bin/vue-tsc.cmd" --noEmit`；测试 `& "node_modules/.bin/vitest.cmd" run`；构建 `& "node_modules/.bin/vite.cmd" build`。**不要跑 `npm run`**。
- IPC 一律走 `@/api/ipc`，不直接 `invoke`。写盘走 `writeSharedFile`。
- 颜色一律 CSS 变量（`var(--paper)` / `var(--ink)` / `var(--accent)` 等），不硬编码 hex；新文件不加 emoji。
- `src/utils/` 下的纯函数**必须**带同名 `.spec.ts`。
- 番外生成失败不得影响已完本的正文——所有写盘只碰 `books/<bookId>/sidestories/` 与藏本索引的 `sideStories[]` 字段。
- 提交信息用 conventional 前缀＋中文，尾行 `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`。不 push。
- 版本只走 `node scripts/bump-version.mjs <major|minor|patch> "说明"`。
- **`src/utils/platformExport.ts` 不改动**：`formatBookForPlatform(book: ExportBook, platform)` 已经吃 `{title, chapters}`，导出范围在拼装阶段决定即可（spec §5 定的分工：格式化归它、拼装归 `sideStory.ts`）。

---

## 文件结构

| 文件 | 职责 |
|---|---|
| `src/utils/sideStory.ts`（新建） | 纯函数：类型、候选归一化、约束块、章数钳制、条目结构、导出拼装 |
| `src/utils/sideStory.spec.ts`（新建） | 上面每个函数的测试 |
| `src/prompts/agents/sideStory.ts`（新建） | 候选发散 / 番外章纲 两对 prompt，按 kind 分支 |
| `src/composables/useSideStory.ts`（新建） | 流程编排：发散 → 出纲 → 逐章写 → 落盘 |
| `src/views/refinery/SideStoryPanel.vue`（新建） | 界面：形态开关、候选卡、自写输入、进度、已生成列表 |
| `src/views/refinery/RefineryControl.vue`（改） | 只挂一个 `<SideStoryPanel />`，不加别的逻辑 |
| `src/composables/useAutoNovel.ts`（改） | 藏本条目加 `sideStories[]` |

---

### Task 1: 番外的类型与候选归一化

**Files:**
- Create: `src/utils/sideStory.ts`
- Test: `src/utils/sideStory.spec.ts`

**Interfaces:**
- Consumes: 无
- Produces:
  - `type SideStoryKind = 'fill' | 'ifline'`
  - `interface SideStoryCandidate { name: string; premise: string; hook: string; readerFeel: string }`
  - `interface SideStoryCandidateSet { candidates: SideStoryCandidate[]; recommended: number }`
  - `function coerceSideStoryCandidates(raw: unknown): SideStoryCandidateSet | null`

- [ ] **Step 1: 写失败的测试**

```ts
import { describe, it, expect } from 'vitest'
import { coerceSideStoryCandidates } from './sideStory'

describe('coerceSideStoryCandidates', () => {
  const good = {
    candidates: [
      { name: '老铁的工牌', premise: '十年前他从程野父亲尸体上取下工牌', hook: '他选择了沉默', readerFeel: '心疼' },
      { name: '锈姬的三年', premise: '信仰崩塌后她怎么活下来', hook: '她把神像熔了打成工具', readerFeel: '唏嘘' },
      { name: '五年后的机械城', premise: '齿轮停转那一分钟城里人在想什么', hook: '没人记得程野的名字', readerFeel: '怅然' }
    ],
    recommended: 1
  }

  it('三个候选加推荐下标，原样收下', () => {
    const r = coerceSideStoryCandidates(good)
    expect(r?.candidates).toHaveLength(3)
    expect(r?.recommended).toBe(1)
    expect(r?.candidates[0].name).toBe('老铁的工牌')
  })

  it('多给的候选截到 3 个（模型爱多写）', () => {
    const four = { ...good, candidates: [...good.candidates, { name: '四', premise: 'p', hook: 'h', readerFeel: 'f' }] }
    expect(coerceSideStoryCandidates(four)?.candidates).toHaveLength(3)
  })

  it('不足 3 个 → null，让调用方重试而不是凑数', () => {
    expect(coerceSideStoryCandidates({ candidates: good.candidates.slice(0, 2), recommended: 0 })).toBeNull()
  })

  it('缺 name 或 premise 的候选算废，整份判 null', () => {
    const bad = { ...good, candidates: [{ ...good.candidates[0], name: '' }, good.candidates[1], good.candidates[2]] }
    expect(coerceSideStoryCandidates(bad)).toBeNull()
  })

  it('推荐下标越界 → 落回 0，不因为一个数字废掉整份候选', () => {
    expect(coerceSideStoryCandidates({ ...good, recommended: 7 })?.recommended).toBe(0)
    expect(coerceSideStoryCandidates({ ...good, recommended: -1 })?.recommended).toBe(0)
  })

  it('结构完全不对 → null', () => {
    expect(coerceSideStoryCandidates(null)).toBeNull()
    expect(coerceSideStoryCandidates('这不是 JSON')).toBeNull()
    expect(coerceSideStoryCandidates({ candidates: '不是数组' })).toBeNull()
  })

  it('hook / readerFeel 缺失可容忍（它们是锦上添花，不是主键）', () => {
    const thin = {
      candidates: good.candidates.map(c => ({ name: c.name, premise: c.premise })),
      recommended: 0
    }
    const r = coerceSideStoryCandidates(thin)
    expect(r?.candidates).toHaveLength(3)
    expect(r?.candidates[0].hook).toBe('')
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/sideStory.spec.ts`
Expected: FAIL —— `Failed to resolve import "./sideStory"`

- [ ] **Step 3: 写最小实现**

```ts
// 番外与世界线分支的纯函数层。
// 设计稿：docs/superpowers/specs/2026-07-28-side-story-branch-design.md
//
// 两种形态（补白 / if 线）共用一条生成链，差别只在候选 prompt 与约束块。
// 这个文件只放不碰 IPC 的部分，方便单测。

export type SideStoryKind = 'fill' | 'ifline'

export interface SideStoryCandidate {
  /** 番外名 */
  name: string
  /** 它写什么 */
  premise: string
  /** 代价或看点 */
  hook: string
  /** 读者感受 */
  readerFeel: string
}

export interface SideStoryCandidateSet {
  /** 恰好 3 个 */
  candidates: SideStoryCandidate[]
  /** candidates 下标 0-2 */
  recommended: number
}

/** 候选数：与创意竞技场的三强同形，多截少弃 */
const CANDIDATE_COUNT = 3

function coerceCandidate(raw: unknown): SideStoryCandidate | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const name = String(r.name ?? '').trim()
  const premise = String(r.premise ?? '').trim()
  // name/premise 是主键：没有它们这条候选没法选也没法写
  if (!name || !premise) return null
  return {
    name,
    premise,
    hook: String(r.hook ?? '').trim(),
    readerFeel: String(r.readerFeel ?? '').trim()
  }
}

export function coerceSideStoryCandidates(raw: unknown): SideStoryCandidateSet | null {
  if (!raw || typeof raw !== 'object') return null
  const list = (raw as Record<string, unknown>).candidates
  if (!Array.isArray(list)) return null
  const candidates = list.slice(0, CANDIDATE_COUNT).map(coerceCandidate)
  if (candidates.length < CANDIDATE_COUNT || candidates.some(c => c === null)) return null
  const rawIndex = Number((raw as Record<string, unknown>).recommended)
  // 推荐下标越界就落回 0：不因为一个数字废掉整份候选
  const recommended = Number.isInteger(rawIndex) && rawIndex >= 0 && rawIndex < CANDIDATE_COUNT ? rawIndex : 0
  return { candidates: candidates as SideStoryCandidate[], recommended }
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/sideStory.spec.ts`
Expected: PASS（7 项）

- [ ] **Step 5: 提交**

```bash
git add src/utils/sideStory.ts src/utils/sideStory.spec.ts
git commit -m "feat(sidestory): 番外候选的类型与归一化

多截少弃：模型多写的截到 3 个，不足 3 个整份判 null 让调用方重试而不是凑数。
name/premise 是主键（没它们既选不了也写不了），hook/readerFeel 缺了可容忍。
推荐下标越界落回 0——不因为一个数字废掉整份候选。

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 2: 两种形态的约束块

这是整个功能的要害。补白与 if 线的**唯一实质差别**就在这里。

**Files:**
- Modify: `src/utils/sideStory.ts`
- Test: `src/utils/sideStory.spec.ts`

**Interfaces:**
- Consumes: `SideStoryKind`（Task 1）
- Produces: `function buildSideStoryConstraints(kind: SideStoryKind, opts?: { divergeSegmentId?: string }): string`

- [ ] **Step 1: 写失败的测试**

```ts
import { buildSideStoryConstraints } from './sideStory'

describe('buildSideStoryConstraints', () => {
  it('补白：正文全部事实锁死', () => {
    const c = buildSideStoryConstraints('fill')
    expect(c).toContain('不得与正文任何既成事实冲突')
    expect(c).toContain('人物生死')
    expect(c).toContain('只能补正文没写的')
  })

  it('if 线：分歧点之前锁死，分歧之后必须付代价', () => {
    const c = buildSideStoryConstraints('ifline', { divergeSegmentId: 'B6' })
    expect(c).toContain('B6')
    expect(c).toContain('一字不改')
    expect(c).toContain('代价')
  })

  it('if 线的约束**不得**包含"全书事实不可动"——那会把分歧本身判成违规', () => {
    const c = buildSideStoryConstraints('ifline', { divergeSegmentId: 'B6' })
    expect(c).not.toContain('不得与正文任何既成事实冲突')
  })

  it('补白的约束不提分歧点（它没有分歧点）', () => {
    const c = buildSideStoryConstraints('fill')
    expect(c).not.toContain('分歧')
  })

  it('两种形态都锁死谜底与世界规则（变的是选择与结局，不是世界怎么运转）', () => {
    for (const kind of ['fill', 'ifline'] as const) {
      expect(buildSideStoryConstraints(kind, { divergeSegmentId: 'B6' })).toContain('世界的运行规则')
    }
  })

  it('if 线缺 divergeSegmentId 时用"最后一段"兜底，不产出空洞的 undefined', () => {
    const c = buildSideStoryConstraints('ifline')
    expect(c).not.toContain('undefined')
    expect(c).toContain('最后一段')
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/sideStory.spec.ts`
Expected: FAIL —— `buildSideStoryConstraints is not a function`

- [ ] **Step 3: 写最小实现**

追加到 `src/utils/sideStory.ts`：

```ts
/**
 * 两种形态的硬约束块，直接进 prompt。
 *
 * 补白与 if 线的**唯一实质差别**就在这里：
 * - 补白：同一条世界线，正文全部事实锁死，只能填缝
 * - if 线：另一条世界线，分歧点之前锁死，之后必须付出代价
 *
 * 两者共有的一条：谜底与世界的运行规则不变。番外变的是"谁做了什么选择"，
 * 不是"这个世界怎么运转"——后者一改，读者对正文的记忆就废了。
 */
export function buildSideStoryConstraints(
  kind: SideStoryKind,
  opts: { divergeSegmentId?: string } = {}
): string {
  const shared = [
    '- 谜底与暗线真相不变，世界的运行规则不变——番外变的是人物的选择与处境，不是世界怎么运转',
    '- 不得引入正文里没有根据的新设定来解决问题'
  ]
  if (kind === 'fill') {
    return [
      '【番外补白·硬约束】',
      '- 不得与正文任何既成事实冲突：人物生死、时间线、物件状态、已兑现的伏笔',
      '- 不得改写正文已发生的事，只能补正文没写的',
      '- 不得让读者在此处才第一次得知正文里已经交代过的关键信息（那是重复交代，不是补白）',
      ...shared
    ].join('\n')
  }
  const segment = (opts.divergeSegmentId || '').trim() || '最后一段'
  return [
    '【if 线·硬约束】',
    `- 分歧点在 ${segment}：该段之前的正文一字不改，番外从这里另走一条`,
    '- 分歧之后必须付出代价：原结局的代价被免除时，必须换一个等价或更重的代价，不许"既要又要"',
    ...shared
  ].join('\n')
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/sideStory.spec.ts`
Expected: PASS（13 项）

- [ ] **Step 5: 提交**

```bash
git add src/utils/sideStory.ts src/utils/sideStory.spec.ts
git commit -m "feat(sidestory): 两种形态的硬约束块

补白与 if 线的唯一实质差别就在这里。补白是"正文全部事实锁死、只能填缝"，
if 线是"分歧点之前一字不改、之后必须付出代价"。

有一条测试专门钉死：if 线的约束**不得**包含"不得与正文任何既成事实冲突"——
那句话会把分歧本身判成违规，等于让 if 线写不出来。

两者共有：谜底与世界的运行规则不变。番外变的是谁做了什么选择，
不是这个世界怎么运转——后者一改，读者对正文的记忆就废了。

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 3: 章数钳制与番外条目结构

**Files:**
- Modify: `src/utils/sideStory.ts`
- Test: `src/utils/sideStory.spec.ts`

**Interfaces:**
- Consumes: `SideStoryKind`（Task 1）
- Produces:
  - `const SIDE_STORY_MIN_CHAPTERS = 2` / `const SIDE_STORY_MAX_CHAPTERS = 3`
  - `function clampSideStoryChapters<T>(list: readonly T[]): T[] | null`
  - `interface SideStoryChapter { index: number; title: string; content: string; summary: string; wordCount: number }`
  - `interface SideStory { id: string; kind: SideStoryKind; title: string; direction: string; chapters: SideStoryChapter[]; createdAt: string }`
  - `interface SideStoryIndexEntry { id: string; title: string; kind: SideStoryKind; chapterCount: number; totalWords: number; createdAt: string }`
  - `function toSideStoryIndexEntry(story: SideStory): SideStoryIndexEntry`
  - `function upsertSideStoryEntry(list: readonly SideStoryIndexEntry[], entry: SideStoryIndexEntry): SideStoryIndexEntry[]`

- [ ] **Step 1: 写失败的测试**

```ts
import {
  clampSideStoryChapters, toSideStoryIndexEntry, upsertSideStoryEntry,
  SIDE_STORY_MIN_CHAPTERS, SIDE_STORY_MAX_CHAPTERS, type SideStory
} from './sideStory'

describe('clampSideStoryChapters', () => {
  it('硬限 2-3 章：4 章截到 3', () => {
    expect(clampSideStoryChapters(['a', 'b', 'c', 'd'])).toEqual(['a', 'b', 'c'])
  })
  it('2 章和 3 章都原样放行', () => {
    expect(clampSideStoryChapters(['a', 'b'])).toEqual(['a', 'b'])
    expect(clampSideStoryChapters(['a', 'b', 'c'])).toEqual(['a', 'b', 'c'])
  })
  it('只有 1 章 → null（让调用方重出章纲，而不是硬凑一章）', () => {
    expect(clampSideStoryChapters(['a'])).toBeNull()
    expect(clampSideStoryChapters([])).toBeNull()
  })
  it('上下限对外可见，界面与 prompt 用同一组常量', () => {
    expect(SIDE_STORY_MIN_CHAPTERS).toBe(2)
    expect(SIDE_STORY_MAX_CHAPTERS).toBe(3)
  })
})

describe('番外条目', () => {
  const story = (over: Partial<SideStory> = {}): SideStory => ({
    id: 'side_1', kind: 'fill', title: '老铁的工牌', direction: '写他取工牌那夜',
    createdAt: '2026-07-28T00:00:00.000Z',
    chapters: [
      { index: 1, title: '工牌', content: '正文一', summary: '', wordCount: 2100 },
      { index: 2, title: '沉默', content: '正文二', summary: '', wordCount: 2000 }
    ],
    ...over
  })

  it('索引条目带章数与总字数（书架上要显示）', () => {
    const e = toSideStoryIndexEntry(story())
    expect(e).toEqual({
      id: 'side_1', title: '老铁的工牌', kind: 'fill',
      chapterCount: 2, totalWords: 4100, createdAt: '2026-07-28T00:00:00.000Z'
    })
  })

  it('同一本书多个番外并存，互不覆盖', () => {
    const a = toSideStoryIndexEntry(story())
    const b = toSideStoryIndexEntry(story({ id: 'side_2', title: '锈姬的三年', kind: 'ifline' }))
    const list = upsertSideStoryEntry(upsertSideStoryEntry([], a), b)
    expect(list.map(x => x.id)).toEqual(['side_1', 'side_2'])
  })

  it('同 id 重跑覆盖同一条，不追加重复项', () => {
    const a = toSideStoryIndexEntry(story())
    const again = toSideStoryIndexEntry(story({ title: '老铁的工牌（重写）' }))
    const list = upsertSideStoryEntry(upsertSideStoryEntry([], a), again)
    expect(list).toHaveLength(1)
    expect(list[0].title).toBe('老铁的工牌（重写）')
  })

  it('不改原数组（调用方常把它当只读的藏本索引）', () => {
    const original: ReturnType<typeof toSideStoryIndexEntry>[] = []
    upsertSideStoryEntry(original, toSideStoryIndexEntry(story()))
    expect(original).toHaveLength(0)
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/sideStory.spec.ts`
Expected: FAIL —— `clampSideStoryChapters is not a function`

- [ ] **Step 3: 写最小实现**

追加到 `src/utils/sideStory.ts`：

```ts
/** 番外硬限 2-3 章：短到一章撑不起一次更新，长过三章就该考虑开新书 */
export const SIDE_STORY_MIN_CHAPTERS = 2
export const SIDE_STORY_MAX_CHAPTERS = 3

/** 多的截掉；不足下限返回 null，让调用方重出章纲而不是硬凑 */
export function clampSideStoryChapters<T>(list: readonly T[]): T[] | null {
  if (list.length < SIDE_STORY_MIN_CHAPTERS) return null
  return list.slice(0, SIDE_STORY_MAX_CHAPTERS)
}

export interface SideStoryChapter {
  index: number
  title: string
  content: string
  summary: string
  wordCount: number
}

export interface SideStory {
  id: string
  kind: SideStoryKind
  title: string
  /** 选定的候选，或作者自己写的一句方向 */
  direction: string
  chapters: SideStoryChapter[]
  createdAt: string
}

/** 藏本索引里挂在母书条目下的摘要（正文快照另存，索引只放门牌） */
export interface SideStoryIndexEntry {
  id: string
  title: string
  kind: SideStoryKind
  chapterCount: number
  totalWords: number
  createdAt: string
}

export function toSideStoryIndexEntry(story: SideStory): SideStoryIndexEntry {
  return {
    id: story.id,
    title: story.title,
    kind: story.kind,
    chapterCount: story.chapters.length,
    totalWords: story.chapters.reduce((sum, c) => sum + (c.wordCount || 0), 0),
    createdAt: story.createdAt
  }
}

/** 同 id 覆盖、异 id 追加；不改原数组（调用方常把藏本索引当只读的） */
export function upsertSideStoryEntry(
  list: readonly SideStoryIndexEntry[],
  entry: SideStoryIndexEntry
): SideStoryIndexEntry[] {
  const at = list.findIndex(x => x.id === entry.id)
  if (at < 0) return [...list, entry]
  const next = [...list]
  next[at] = entry
  return next
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/sideStory.spec.ts`
Expected: PASS（21 项）

- [ ] **Step 5: 提交**

```bash
git add src/utils/sideStory.ts src/utils/sideStory.spec.ts
git commit -m "feat(sidestory): 章数钳制与番外条目结构

硬限 2-3 章：多的截掉，不足 2 章返回 null 让调用方重出章纲而不是硬凑一章。
藏本索引里同 id 覆盖、异 id 追加，且不改原数组——调用方常把索引当只读的。

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 4: 导出拼装（正文 / 番外 / 正文＋番外）

`platformExport.ts` 不动——它已经吃 `{title, chapters}`，范围在拼装阶段决定。

**Files:**
- Modify: `src/utils/sideStory.ts`
- Test: `src/utils/sideStory.spec.ts`

**Interfaces:**
- Consumes: `SideStory`（Task 3）、`ExportBook` / `ExportChapter`（`@/utils/platformExport`，已存在）
- Produces:
  - `type SideStoryExportScope = 'main' | 'side' | 'both'`
  - `function buildExportBook(main: { title: string; chapters: readonly ExportChapter[] }, sides: readonly SideStory[], scope: SideStoryExportScope): ExportBook`

- [ ] **Step 1: 写失败的测试**

```ts
import { buildExportBook, type SideStory } from './sideStory'

describe('buildExportBook', () => {
  const main = {
    title: '齿轮少年',
    chapters: [
      { title: '拾荒少年', content: '正文第一章' },
      { title: '齿轮', content: '正文第二章' }
    ]
  }
  const side: SideStory = {
    id: 'side_1', kind: 'fill', title: '老铁的工牌', direction: 'd',
    createdAt: '2026-07-28T00:00:00.000Z',
    chapters: [
      { index: 1, title: '工牌', content: '番外第一章', summary: '', wordCount: 10 },
      { index: 2, title: '沉默', content: '番外第二章', summary: '', wordCount: 10 }
    ]
  }

  it('只导正文', () => {
    const b = buildExportBook(main, [side], 'main')
    expect(b.chapters.map(c => c.title)).toEqual(['拾荒少年', '齿轮'])
  })

  it('只导番外，章标题带「番外·<番外名>」前缀', () => {
    const b = buildExportBook(main, [side], 'side')
    expect(b.chapters.map(c => c.title)).toEqual(['番外·老铁的工牌 工牌', '番外·老铁的工牌 沉默'])
  })

  it('正文＋番外：番外接在正文之后，章序不乱', () => {
    const b = buildExportBook(main, [side], 'both')
    expect(b.chapters.map(c => c.content)).toEqual(['正文第一章', '正文第二章', '番外第一章', '番外第二章'])
  })

  it('多个番外按给定顺序依次追加', () => {
    const second: SideStory = {
      ...side, id: 'side_2', title: '锈姬的三年', kind: 'ifline',
      chapters: [{ index: 1, title: '熔炉', content: '第二篇番外', summary: '', wordCount: 10 }]
    }
    const b = buildExportBook(main, [side, second], 'both')
    expect(b.chapters).toHaveLength(5)
    expect(b.chapters[4].title).toBe('番外·锈姬的三年 熔炉')
  })

  it('书名始终用母书名（番外是同一本书的更新，不是新书）', () => {
    expect(buildExportBook(main, [side], 'side').title).toBe('齿轮少年')
  })

  it('没有番外时 side 范围返回空章列表，不炸也不冒充正文', () => {
    const b = buildExportBook(main, [], 'side')
    expect(b.chapters).toEqual([])
    expect(b.title).toBe('齿轮少年')
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/sideStory.spec.ts`
Expected: FAIL —— `buildExportBook is not a function`

- [ ] **Step 3: 写最小实现**

在 `src/utils/sideStory.ts` 顶部加导入，并追加函数：

```ts
import type { ExportBook, ExportChapter } from './platformExport'

/** 导出范围：正文 / 番外 / 正文＋番外 */
export type SideStoryExportScope = 'main' | 'side' | 'both'

/**
 * 拼装导出用的书。
 *
 * platformExport.ts 只管格式化（各平台的章标题约定），拼装归这里——
 * 它已经吃 { title, chapters }，所以"导出范围"在这一层决定就够了，不必去改它。
 *
 * 番外章标题带「番外·<番外名>」前缀：发到平台上接着更新时，读者一眼看得出这是番外。
 */
export function buildExportBook(
  main: { title: string; chapters: readonly ExportChapter[] },
  sides: readonly SideStory[],
  scope: SideStoryExportScope
): ExportBook {
  const sideChapters: ExportChapter[] = sides.flatMap(story =>
    story.chapters.map(c => ({ title: `番外·${story.title} ${c.title}`, content: c.content }))
  )
  const chapters =
    scope === 'main' ? [...main.chapters]
      : scope === 'side' ? sideChapters
        : [...main.chapters, ...sideChapters]
  // 书名始终用母书名：番外是同一本书的更新，不是新书
  return { title: main.title, chapters }
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/sideStory.spec.ts`
Expected: PASS（27 项）

- [ ] **Step 5: 类型检查与提交**

```bash
& "node_modules/.bin/vue-tsc.cmd" --noEmit
git add src/utils/sideStory.ts src/utils/sideStory.spec.ts
git commit -m "feat(sidestory): 导出拼装三范围

platformExport.ts 一行没改——它已经吃 { title, chapters }，导出范围在拼装阶段
决定就够了。格式化归它、拼装归这里，是 spec 定的分工。

番外章标题带「番外·<番外名>」前缀，发到平台接着更新时读者一眼认得出；
书名始终用母书名——番外是同一本书的更新，不是新书。

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 5: 两对 prompt

**Files:**
- Create: `src/prompts/agents/sideStory.ts`

**Interfaces:**
- Consumes: `SideStoryKind`、`buildSideStoryConstraints`、`SIDE_STORY_MIN_CHAPTERS`、`SIDE_STORY_MAX_CHAPTERS`（`@/utils/sideStory`）
- Produces:
  - `function buildSideStoryCandidateSystemPrompt(kind: SideStoryKind): string`
  - `function buildSideStoryCandidateUserPrompt(opts: { bookTitle: string; canonJson: string; chapterDigest: string; kind: SideStoryKind; divergeSegmentId?: string }): string`
  - `function buildSideStoryOutlineSystemPrompt(kind: SideStoryKind): string`
  - `function buildSideStoryOutlineUserPrompt(opts: { direction: string; canonJson: string; chapterDigest: string; targetWordsPerChapter: number; kind: SideStoryKind; divergeSegmentId?: string }): string`

prompt 是纯字符串，按项目惯例不写单测（`CLAUDE.md` §5.5：改 prompt 不要测）。

- [ ] **Step 1: 写文件**

```ts
// 番外与世界线分支的 prompt。
// 设计稿：docs/superpowers/specs/2026-07-28-side-story-branch-design.md
//
// 两种形态共用同一条链，prompt 只在"要它发散什么"与"约束块"两处分叉。
// 约束块本身在 utils/sideStory.ts 里（那里可测），这里只负责组装。

import {
  buildSideStoryConstraints, SIDE_STORY_MIN_CHAPTERS, SIDE_STORY_MAX_CHAPTERS,
  type SideStoryKind
} from '@/utils/sideStory'

const KIND_LABEL: Record<SideStoryKind, string> = {
  fill: '番外补白',
  ifline: 'if 线'
}

const KIND_BRIEF: Record<SideStoryKind, string> = {
  fill: [
    '番外补白写的是**正文没写的**：配角视角、前传、多年后、日常侧写。',
    '它与正文同属一条世界线，只补空白，不改已发生的事。',
    '好的补白让读者回头再看正文时，某个细节忽然有了分量。'
  ].join('\n'),
  ifline: [
    'if 线写的是**另一条世界线**：从分歧点起，主角做了不同的选择。',
    '它不推翻分歧点之前的任何事，只让之后长成另一个样子。',
    '好的 if 线让读者看完后更懂原结局为什么是那个结局——代价换了，重量不能轻。'
  ].join('\n')
}

export function buildSideStoryCandidateSystemPrompt(kind: SideStoryKind): string {
  return `你是网文主编，替一本已完本的书策划${KIND_LABEL[kind]}。

${KIND_BRIEF[kind]}

产出恰好 3 个**互斥**的候选：它们要指向不同的人物、不同的时间、不同的情绪，
不许是同一个点子的三种说法。每个候选给：
- name：番外名（6-12 字，像正式标题）
- premise：它写什么（一两句说清）
- hook：代价或看点（读者为什么要看这一篇）
- readerFeel：读者读完的感受（一个词到一句话）

再给 recommended：你最推荐的候选下标（0/1/2），以及 rationale：一句话说明为什么推荐它。

只输出 JSON，不要 markdown 包裹、不要解释：
{"candidates":[{"name":"","premise":"","hook":"","readerFeel":""}],"recommended":0,"rationale":""}`
}

export function buildSideStoryCandidateUserPrompt(opts: {
  bookTitle: string
  canonJson: string
  chapterDigest: string
  kind: SideStoryKind
  divergeSegmentId?: string
}): string {
  return `【已完本的书】《${opts.bookTitle}》

【故事 canon】
${opts.canonJson}

【全书章节梗概】
${opts.chapterDigest}

${buildSideStoryConstraints(opts.kind, { divergeSegmentId: opts.divergeSegmentId })}

请产出 3 个${KIND_LABEL[opts.kind]}候选。`
}

export function buildSideStoryOutlineSystemPrompt(kind: SideStoryKind): string {
  return `你是网文细纲师，把一个${KIND_LABEL[kind]}方向展开成可直接开写的章纲。

章数必须在 ${SIDE_STORY_MIN_CHAPTERS}-${SIDE_STORY_MAX_CHAPTERS} 章之间——番外是一次更新的体量，
不是新开一本书。每章给：
- title：章标题
- summary：本章讲什么（两三句）
- beats：3-5 拍，每拍 { emotion（读者此刻该感到什么）, function（铺垫|冲突|反转|爽点|沉淀|钩子）, estWords（预估字数） }
  各拍 estWords 之和约等于本章目标字数

只输出 JSON，不要 markdown 包裹、不要解释：
{"chapters":[{"title":"","summary":"","beats":[{"emotion":"","function":"","estWords":0}]}]}`
}

export function buildSideStoryOutlineUserPrompt(opts: {
  direction: string
  canonJson: string
  chapterDigest: string
  targetWordsPerChapter: number
  kind: SideStoryKind
  divergeSegmentId?: string
}): string {
  return `【本篇方向】
${opts.direction}

【故事 canon】
${opts.canonJson}

【全书章节梗概】
${opts.chapterDigest}

${buildSideStoryConstraints(opts.kind, { divergeSegmentId: opts.divergeSegmentId })}

每章目标字数：${opts.targetWordsPerChapter} 字。请产出章纲。`
}
```

- [ ] **Step 2: 类型检查**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit`
Expected: 无输出（零错误）

- [ ] **Step 3: 提交**

```bash
git add src/prompts/agents/sideStory.ts
git commit -m "feat(sidestory): 候选发散与章纲两对 prompt

两种形态共用一条链，prompt 只在"发散什么"与"约束块"两处分叉。
约束块本身留在 utils/sideStory.ts（那里可测），这里只组装。

候选要求三个互斥方向——不同人物、不同时间、不同情绪，
不许是同一个点子的三种说法（竞技场同源教训）。

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 6: 流程编排

**Files:**
- Create: `src/composables/useSideStory.ts`

**Interfaces:**
- Consumes: Task 1-5 的全部导出；既有的 `useAgentStream`、`extractJsonFromText`（`@/utils/agentActions`）、`normalizeBeatBudget`（`@/utils/beatBudget`）、`fixParagraphStyle`（`@/utils/paragraphStyle`）、`countProseCharacters`、`readSharedFile` / `writeSharedFile`（`@/api/ipc`）
- Produces:
  - `function useSideStory()` 返回 `{ candidates, generating, progress, story, proposeCandidates, writeSideStory, loadSideStories }`

有 IPC 依赖，按项目惯例不单测（`CLAUDE.md` §5.5），靠 Task 9 的真机验证。

- [ ] **Step 1: 写文件**

关键点，实现时逐条照做：

1. `proposeCandidates(kind, divergeSegmentId?)`：读 `books/<bookId>/story_canon.json` 与
   `books/<bookId>/publishing_state.json`，把章节压成梗概（每章 `第N章 标题：summary`，
   没有 summary 就取正文前 60 字），调 `Architect` 角色出候选，
   `extractJsonFromText` → `coerceSideStoryCandidates`；返回 null 时**重试一次**再放弃。
2. `writeSideStory(kind, direction, divergeSegmentId?)`：
   - 出章纲 → `extractJsonFromText` → `clampSideStoryChapters`；返回 null 时重试一次。
   - 每章 `normalizeBeatBudget(beats, targetWordsPerChapter)`。
   - 逐章调 `callChronicler` 同款路径写正文。**不要复制 `useAutoNovel` 的私有函数**——
     `callChronicler` 目前是模块私有；本任务改为在 `useSideStory` 内直接用
     `useAgentStream().invokeStream('Chronicler', …)`，system 用既有的
     `buildChroniclerSystemMsg`（`@/prompts/agents/chronicler`），user 里带上
     本篇方向、约束块、上一章结尾原文、本章 beats。
   - 每章写完过 `fixParagraphStyle`，`wordCount = countProseCharacters(body)`。
   - 每章调一次校雠官（`auditChapterConsistency` 同款调用）；补白喂全书梗概、
     if 线只喂分歧点之前的梗概。结果存进 `story.consistencyAudits`。
3. 落盘 `books/<bookId>/sidestories/<sideId>.json`，`sideId = 'side_' + Date.now()`。
4. `loadSideStories()`：列 `books/<bookId>/sidestories/` 下全部文件。
5. 全程 `progress` ref 报进度（`出候选中 / 出章纲中 / 写第 N/M 章 / 校雠中 / 已落盘`），
   界面直接绑它。
6. 任何一步失败：`generating = false`，`progress` 写明失败原因，**不抛到界面之外**——
   番外失败不得影响已完本的正文。

- [ ] **Step 2: 类型检查**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit`
Expected: 无输出

- [ ] **Step 3: 全量测试不得变红**

Run: `& "node_modules/.bin/vitest.cmd" run`
Expected: 既有全部通过，无新增失败

- [ ] **Step 4: 提交**

```bash
git add src/composables/useSideStory.ts
git commit -m "feat(sidestory): 流程编排（发散→出纲→逐章写→校雠→落盘）

候选与章纲解析失败各重试一次再放弃——一次解析失败就报废，是 v46 canon
判死的老教训。每章过 normalizeBeatBudget 与 fixParagraphStyle；
校雠官的对账范围按形态分：补白喂全书梗概，if 线只喂分歧点之前的。

任何一步失败都只落在进度文案上，不抛到界面之外——番外失败不得影响已完本的正文。

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 7: 界面

**Files:**
- Create: `src/views/refinery/SideStoryPanel.vue`
- Modify: `src/views/refinery/RefineryControl.vue`（只挂组件，不加逻辑）

**Interfaces:**
- Consumes: `useSideStory()`（Task 6）、`SIDE_STORY_MIN_CHAPTERS` / `SIDE_STORY_MAX_CHAPTERS`

- [ ] **Step 1: 写组件**

结构（照做）：

```
番外
  形态：( ) 番外补白   ( ) if 线          ← 单选，默认番外补白
  [ 发散候选 ]                            ← 未完本的书禁用，tooltip 说明原因
  ── 候选（三张卡，推荐那张带标记）──
  1. 老铁的工牌 / premise / hook / readerFeel     [选它]
  2. …                                            [选它]
  3. …                                            [选它]
  ── 或自己写一句方向 ──
  [                                    ]  [ 写番外 ]
  ── 进度 ──
  出章纲中… / 写第 2/3 章… / 校雠中…
  ── 已生成 ──
  · 老铁的工牌（补白）3章 6.2千字   [看] [导出]
```

要点：
- 颜色一律 CSS 变量，不硬编码 hex；不加 emoji。
- 生成中禁用「发散候选」「写番外」两个按钮——按钮的可点状态必须与它真能不能办事一致
  （v55 那个「确认发车」死按钮的教训）。
- 「看」展开该番外的正文，只读。
- 「导出」弹三选一（正文 / 番外 / 正文＋番外），走 `buildExportBook` + `formatBookForPlatform`。

`RefineryControl.vue` 只加两行：`import SideStoryPanel from './SideStoryPanel.vue'` 与
模板里一个 `<SideStoryPanel />`。

- [ ] **Step 2: 类型检查与构建**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit` 然后 `& "node_modules/.bin/vite.cmd" build`
Expected: 零错误，构建通过

- [ ] **Step 3: 提交**

```bash
git add src/views/refinery/SideStoryPanel.vue src/views/refinery/RefineryControl.vue
git commit -m "feat(sidestory): 精修界面的番外面板

独立成组件，RefineryControl.vue（已 1134 行）只加一行挂载，不再往里塞逻辑。

生成中禁用两个动作按钮——按钮的可点状态必须与它真能不能办事一致，
这是 v55「确认发车」死按钮的教训。

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 8: 藏本索引挂 sideStories

**Files:**
- Modify: `src/composables/useAutoNovel.ts`（`archiveToLibrary` 的 entry 组装处，约 795-804 行）

**Interfaces:**
- Consumes: `SideStoryIndexEntry`（Task 3）
- Produces: 藏本条目多一个可选字段 `sideStories?: SideStoryIndexEntry[]`

- [ ] **Step 1: 改实现**

在 `archiveToLibrary` 组装 `entry` 时，保留旧条目已有的 `sideStories`：

```ts
const previous = index.find((x: any) => x?.id === id)
const entry = {
  id,
  file,
  title: state.value.outline.title,
  chapterCount: state.value.chapters.length,
  totalWords,
  completed,
  archivedAt: new Date().toISOString(),
  // 番外挂在母书条目下：重复归档（如完本后又改了一章）不许把已生成的番外冲掉
  ...(Array.isArray(previous?.sideStories) && previous.sideStories.length
    ? { sideStories: previous.sideStories }
    : {}),
  ...(state.value.skillReportFile ? { skillReportFile: state.value.skillReportFile } : {})
}
```

`useSideStory` 落盘番外后，用 `upsertSideStoryEntry` 更新该母书条目的 `sideStories`。
旧索引没有这个字段时按空数组处理，**不改写旧档的其他字段**。

- [ ] **Step 2: 类型检查与全量测试**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit` 然后 `& "node_modules/.bin/vitest.cmd" run`
Expected: 零错误，全部通过

- [ ] **Step 3: 提交**

```bash
git add src/composables/useAutoNovel.ts
git commit -m "feat(sidestory): 藏本条目挂 sideStories

重复归档（完本后又改了一章）不许把已生成的番外冲掉——保留旧条目的 sideStories。
旧索引没有这个字段时按空数组处理，不改写旧档其他字段。

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 9: 真机验证

**Files:** 无代码改动（发现问题时回到对应任务修）

- [ ] **Step 1: 出版本与二进制**

```bash
node scripts/bump-version.mjs minor "番外与世界线分支"
& "node_modules/.bin/vite.cmd" build
taskkill //IM novgen.exe //F
cargo build --release --manifest-path src-tauri/Cargo.toml
```

启动时带调试口，工作区用已完本的 v55：

```powershell
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9223'
$env:OMNI_SHARED_WORKSPACE='D:\Omni-Factory\novgen-v55'
Start-Process 'E:\Omni-Factory-UI\src-tauri\target\release\novgen.exe'
```

- [ ] **Step 2: 逐条验收（对《齿轮少年》，15 章已完本）**

| 验收项 | 怎么判 |
|---|---|
| 补白形态出 3 个互斥候选 | 三个候选指向不同人物/时间/情绪，不是一个点子的三种说法 |
| 补白番外 2-3 章、字数达标 | 每章落在目标字数 ±20% 内（beatBudget 已归一，不该重蹈写长） |
| 补白不与正文打架 | 读校雠官逐章记录；抽读正文，核对人物生死/时间线/物件状态 |
| if 线分歧点之前无改动 | 番外正文不得叙述与分歧点之前不符的事 |
| if 线代价被写出来 | 原结局的代价被免除时，能指出换上的新代价是什么 |
| 书架形态 | 母书下挂一层，不多出一本书 |
| 导出三范围 | 正文 / 番外 / 正文＋番外，番外章标题带「番外·<番外名>」前缀，章序正确 |
| 失败不伤正文 | 中途关掉生成，母书的 15 章与 skill_report 完好 |

- [ ] **Step 3: 读数归档**

把验收结果写进 `GOAL.md`（新增一节「番外与世界线分支 v1 验收」），
含实际章数、字数、校雠官发现数、以及任何未达标项。**不许把没验的写成验了。**

- [ ] **Step 4: 提交**

```bash
git add GOAL.md
git commit -m "docs(goal): 番外与世界线分支 v1 真机验收读数

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Self-Review

**1. Spec 覆盖**

| spec 段 | 落在哪个任务 |
|---|---|
| §2 生成链（发散/定向/章纲/写/两闸/落盘） | Task 5（prompt）、Task 6（编排） |
| §3.1 补白约束 + 校雠对全书 | Task 2（约束块）、Task 6（校雠范围） |
| §3.2 if 线约束 + 校雠只对分歧前 | Task 2、Task 6 |
| §4.1 落盘 `books/<id>/sidestories/` | Task 6 |
| §4.2 藏本索引 `sideStories[]` | Task 3（结构）、Task 8（写入） |
| §4.3 导出三范围＋前缀 | Task 4 |
| §5 代码边界（四新建＋两改动） | Task 1-8；`platformExport.ts` 经核实**无需改动**，见 Global Constraints |
| §6 测试清单 | Task 1-4 的测试逐条对应 |
| §7 不做的 | 计划里无对应任务，符合预期 |
| §8 验收 | Task 9 |

**2. 占位符扫描**：无 TBD/TODO；Task 6、7 没给完整代码，但给了逐条照做的实现要点与明确的函数/文件名——它们是编排与界面层，按项目惯例不单测，逐行代码留给实施者。

**3. 类型一致性**：`SideStoryKind`、`SideStory`、`SideStoryIndexEntry`、`SideStoryExportScope`、
`clampSideStoryChapters`、`toSideStoryIndexEntry`、`upsertSideStoryEntry`、`buildExportBook`、
`buildSideStoryConstraints` 在 Task 1-4 定义，Task 5-8 引用的名字与之逐一对上。
`ExportBook` / `ExportChapter` 取自既有 `platformExport.ts`，签名已核实。
