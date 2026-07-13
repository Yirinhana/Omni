# 刀一 · 设定制作权 + 译官 subagent 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让砚秋把谈定的散文设定逐字定稿为全书地基（authored_setting.md），译官从散文接地派生结构化 canon，管线在此地基上跳过生成、只写正文；根治"另开设定"与 canon 截断误诊。

**Architecture:** 新增 `authored_setting.md` 作为权威散文圣经，`loadStudioContext` 逐字注入且触发 `hasBible` 跳过世界构建；重构 canon 生成为"从散文接地、分段、截断感知"；`start()` 在 authored 模式下不清设定、不自动生成；新增砚秋工具 `author_setting`（五处同步）。

**Tech Stack:** Vue 3 + TypeScript 前端（composables/utils/prompts），vitest；无 Rust 改动（译官复用 `Architect` role）。

## Global Constraints

- IPC 必须走 `@/api/ipc`；写盘走 `writeSharedFile`（前端）/ `atomic_write`（Rust）。
- 呈现给用户的只有自然语言：JSON/文件格式不得出现在对话与留痕中。
- 砚秋仍自称"小女子"，声口不变（本刀不改 concierge 人设，仅加工具表条目）。
- 砚秋工具改动五处同步：`agentActions.ts`(类型+白名单+validate) → `useAgentChat.ts`(executeAction) → `humanizeToolName` → `ACTION_TOUCHED_FILES` → `concierge.ts`(工具表)。
- `src/utils/` 下纯函数必须带 vitest（同名 `.spec.ts`）。
- 散文逐字采用：`authored_setting.md` 存用户确认的原文，砚秋不改写。
- 本机命令用 `& "node_modules/.bin/vitest.cmd" run` / `vue-tsc.cmd --noEmit` / `vite.cmd build`；Rust 用 `cargo --manifest-path src-tauri/Cargo.toml`。不 `git push`。
- 真机验收：`taskkill //IM novgen.exe //F` → vite build → cargo build --release → 带 `--remote-debugging-port=9223` 启动 → CDP 驱动。

---

## File Structure

- Create `src/utils/canonFromProse.ts` — 纯函数：截断判定 + canon 接地校验。
- Create `src/utils/canonFromProse.spec.ts` — 上者的 vitest。
- Create `src/prompts/agents/structor.ts` — 译官接地翻译 prompt（散文→canon，分段）。
- Modify `src/composables/useAutoNovel.ts` — 新增 `AUTHORED_SETTING_FILE` 常量；`loadStudioContext` 优先读散文；重构 `buildStoryCanon`→`deriveCanonFromProse`（分段/接地/截断感知）；新增 `saveAuthoredSetting`/`authorSetting`；`start()` authored 模式；导出新方法。
- Modify `src/utils/agentActions.ts` — `author_setting` 类型+白名单+validate。
- Modify `src/composables/useAgentChat.ts` — executeAction 分支 + humanizeToolName + ACTION_TOUCHED_FILES。
- Modify `src/prompts/agents/concierge.ts` — 工具表加 `author_setting` 条目。

---

## Task 1: 纯函数——截断判定 + canon 接地校验（TDD）

**Files:**
- Create: `src/utils/canonFromProse.ts`
- Test: `src/utils/canonFromProse.spec.ts`

**Interfaces:**
- Produces:
  - `isTruncatedJson(raw: string): boolean` —— 输入一段（可能被截断的）文本，判断其 JSON 是否未闭合（花括号/方括号/字符串未收尾）。
  - `assertCanonGrounded(canon: StoryCanon, prose: string): { ok: boolean; issues: string[] }` —— 校验 canon 是否接地于散文：主角名出现在散文中、每张卡名出现在散文中、cards 非空。

- [ ] **Step 1: 写失败测试**

```typescript
// src/utils/canonFromProse.spec.ts
import { describe, it, expect } from 'vitest'
import { isTruncatedJson, assertCanonGrounded } from './canonFromProse'
import { createEmptyCanon } from './storyCanon'

describe('isTruncatedJson', () => {
  it('完整 JSON 不算截断', () => {
    expect(isTruncatedJson('{"a":1,"cards":[{"name":"莱娜"}]}')).toBe(false)
  })
  it('花括号未闭合算截断', () => {
    expect(isTruncatedJson('{"protagonist":"莱娜","cards":[{"name":"莱娜","gender":"')).toBe(true)
  })
  it('方括号未闭合算截断', () => {
    expect(isTruncatedJson('{"cards":[{"name":"莱娜"}')).toBe(true)
  })
  it('字符串未收尾算截断', () => {
    expect(isTruncatedJson('{"a":"未完的字')).toBe(true)
  })
})

describe('assertCanonGrounded', () => {
  const prose = '主角莱娜·灰帽，矿工遗孤。反派守夜席首座司灯者。'
  it('主角名与卡名都在散文里则通过', () => {
    const canon = createEmptyCanon()
    canon.protagonist = '莱娜·灰帽'
    canon.cards = [{ name: '莱娜·灰帽', aliases: [], role: 'major', attributes: {}, relationships: [], motivation: { core: '', root: '', throughLine: '', redLine: '', evolution: '' } }]
    expect(assertCanonGrounded(canon, prose).ok).toBe(true)
  })
  it('主角名不在散文里则不过并报出', () => {
    const canon = createEmptyCanon()
    canon.protagonist = '林渊'
    canon.cards = [{ name: '林渊', aliases: [], role: 'major', attributes: {}, relationships: [], motivation: { core: '', root: '', throughLine: '', redLine: '', evolution: '' } }]
    const r = assertCanonGrounded(canon, prose)
    expect(r.ok).toBe(false)
    expect(r.issues.join('')).toContain('林渊')
  })
  it('cards 为空则不过', () => {
    const canon = createEmptyCanon()
    canon.protagonist = '莱娜·灰帽'
    expect(assertCanonGrounded(canon, prose).ok).toBe(false)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/canonFromProse.spec.ts`
Expected: FAIL（`canonFromProse` 模块不存在）

- [ ] **Step 3: 写最小实现**

```typescript
// src/utils/canonFromProse.ts
import type { StoryCanon } from './storyCanon'

/** 判断一段文本里的 JSON 是否被截断（未闭合的括号或字符串）。忽略字符串内的括号。 */
export function isTruncatedJson(raw: string): boolean {
  let inStr = false
  let escaped = false
  let curly = 0
  let square = 0
  for (const ch of raw) {
    if (inStr) {
      if (escaped) { escaped = false; continue }
      if (ch === '\\') { escaped = true; continue }
      if (ch === '"') inStr = false
      continue
    }
    if (ch === '"') inStr = true
    else if (ch === '{') curly++
    else if (ch === '}') curly--
    else if (ch === '[') square++
    else if (ch === ']') square--
  }
  return inStr || curly > 0 || square > 0
}

/** canon 必须接地于散文：主角名 + 每张卡名都应能在散文里找到；cards 非空。 */
export function assertCanonGrounded(canon: StoryCanon, prose: string): { ok: boolean; issues: string[] } {
  const issues: string[] = []
  const hay = prose || ''
  if (!canon.cards.length) issues.push('canon 没有任何角色卡')
  if (!canon.protagonist || !hay.includes(canon.protagonist)) {
    issues.push(`主角名「${canon.protagonist || '(空)'}」不在散文设定里——疑似译官发明了角色`)
  }
  for (const c of canon.cards) {
    const inProse = hay.includes(c.name) || (c.aliases || []).some(a => a && hay.includes(a))
    if (!inProse) issues.push(`角色「${c.name}」不在散文设定里——疑似发明`)
  }
  return { ok: issues.length === 0, issues }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/canonFromProse.spec.ts`
Expected: PASS（7 个断言全绿）

- [ ] **Step 5: 提交**

```bash
git add src/utils/canonFromProse.ts src/utils/canonFromProse.spec.ts
git commit -F <scratchpad 提交信息文件>
# 信息：feat(agent): canon 接地校验 + JSON 截断判定纯函数
```

---

## Task 2: 译官接地翻译 prompt

**Files:**
- Create: `src/prompts/agents/structor.ts`

**Interfaces:**
- Produces:
  - `buildStructorSystemPrompt(): string`
  - `buildStructorUserPrompt(args: { prose: string; segment: 'protagonist' | 'secondary' | 'meta' }): string`

纯字符串模块，不写单测（prompt 无意义测）；真机在 Task 7 验证。

- [ ] **Step 1: 写模块**

```typescript
// src/prompts/agents/structor.ts
// 译官（结构化）：把用户逐字定稿的散文设定，接地翻译成结构化 canon 片段。
// 铁律：只准从散文里抽取"散文中已存在"的人物与设定，禁止发明散文里没有的任何角色/力量/结局。

export function buildStructorSystemPrompt(): string {
  return [
    '你是「译官」，听雪庐的结构化档案译员。你的唯一职责：把一份已定稿的散文设定，',
    '逐条翻译成结构化 JSON，供写作管线使用。',
    '',
    '铁律（违反即失败）：',
    '1. 只准翻译散文里"已经写明"的人物与设定；严禁发明散文中不存在的角色、力量体系、',
    '   结局或专有名词。宁可留空，不可杜撰。',
    '2. 主角的正式名必须与散文完全一致，不得另起名字或代号。',
    '3. 输出纯 JSON，不要任何解释、不要 markdown 代码块包裹。',
  ].join('\n')
}

export function buildStructorUserPrompt(args: { prose: string; segment: 'protagonist' | 'secondary' | 'meta' }): string {
  const shape: Record<typeof args.segment, string> = {
    protagonist: '只输出：{ "protagonist": "主角正式名", "cards": [ 主角与所有 major 角色卡 ] }。每张卡字段：name, aliases[], role("major"), gender?, race?, appearance?, background?, attributes{}, personality?, speechStyle?, relationships[{who,as}], motivation{core,root,throughLine,redLine,evolution}, secret?。',
    secondary: '只输出：{ "cards": [ 所有 secondary（次要）角色卡，字段同上但 role="secondary" ] }。散文里没有次要角色就输出 {"cards":[]}。',
    meta: '只输出：{ "villainPlan": {who,truePlan,publicCover?}, "mysteries": [{question,answer,revealBy?}], "endingDirection": "结局走向" }。散文没写的项留空字符串或空数组。',
  }
  return [
    '【已定稿散文设定（唯一事实来源，逐字为准）】',
    args.prose,
    '',
    '【本次只翻译这一段】',
    shape[args.segment],
    '',
    '直接输出该段 JSON。',
  ].join('\n')
}
```

- [ ] **Step 2: 类型检查**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit`
Expected: 无新增错误

- [ ] **Step 3: 提交**

```bash
git add src/prompts/agents/structor.ts
git commit -F <scratchpad>   # feat(agent): 译官接地翻译 prompt（散文→canon，禁止发明）
```

---

## Task 3: authored_setting.md 存储 + loadStudioContext 优先散文

**Files:**
- Modify: `src/composables/useAutoNovel.ts`（常量区 :53 附近；`loadStudioContext` :452-474）

**Interfaces:**
- Produces:
  - `export const AUTHORED_SETTING_FILE = 'authored_setting.md'`
  - `async function saveAuthoredSetting(prose: string): Promise<void>` —— 逐字 atomic 写 `authored_setting.md`。
  - `loadStudioContext` 变更：`authored_setting.md` 非空时 `bibleText=其全文`（逐字，不经 formatStudioBibleForPrompt），`hasBible=true`。

- [ ] **Step 1: 加常量**（在 `export const CANON_FILE = 'story_canon.json'` 附近）

```typescript
export const AUTHORED_SETTING_FILE = 'authored_setting.md'
```

- [ ] **Step 2: 改 `loadStudioContext`**（:452-474，在读 studio_bible.json 之前插入散文优先分支）

```typescript
async function loadStudioContext(): Promise<{ profileText: string; bibleText: string; hasBible: boolean }> {
  let profileText = ''
  let bibleText = ''
  let hasBible = false
  try {
    // ...原有 profile 读取逻辑保持不变...
  } catch { /* 无画像不影响 */ }
  // ★ authored 优先：用户逐字定稿的散文即权威圣经，原样注入，不结构化、不翻译
  try {
    const authored = await readSharedFile(AUTHORED_SETTING_FILE)
    if (authored && authored.trim()) {
      return { profileText, bibleText: authored, hasBible: true }
    }
  } catch { /* 无 authored 圣经就走结构化 bible */ }
  try {
    const raw = await readSharedFile('studio_bible.json')
    // ...原有 studio_bible.json 逻辑保持不变...
  } catch { /* 无 bible 不影响 */ }
  return { profileText, bibleText, hasBible }
}
```

- [ ] **Step 3: 加 `saveAuthoredSetting`**（放在 `buildBibleFromSeed` 附近 :481 之前）

```typescript
/** 逐字保存用户定稿的散文设定为权威圣经。原样落盘，不做任何改写。 */
async function saveAuthoredSetting(prose: string): Promise<void> {
  await writeSharedFile(AUTHORED_SETTING_FILE, prose)
}
```

- [ ] **Step 4: 类型检查**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit`
Expected: 无新增错误（`saveAuthoredSetting` 暂未被调用，会有 unused 警告，Task 4 接上）

- [ ] **Step 5: 提交**

```bash
git add src/composables/useAutoNovel.ts
git commit -F <scratchpad>   # feat(agent): authored_setting.md 权威散文圣经 + loadStudioContext 逐字注入
```

---

## Task 4: deriveCanonFromProse（分段/接地/截断感知）+ authorSetting 编排 + 导出

**Files:**
- Modify: `src/composables/useAutoNovel.ts`（`buildStoryCanonOnce` :915-931 改造；新增 `deriveCanonFromProse`、`authorSetting`；导出对象 :2189 附近）

**Interfaces:**
- Consumes: `isTruncatedJson`, `assertCanonGrounded`（Task 1）；`buildStructorSystemPrompt`, `buildStructorUserPrompt`（Task 2）；`saveAuthoredSetting`（Task 3）；`coerceCanon`, `coerceCard`（现有 :933-972）。
- Produces:
  - `async function deriveCanonFromProse(prose: string, seed: AutoNovelSeed): Promise<StoryCanon>` —— 分段调用译官（protagonist→secondary→meta），合并、coerce、接地校验；截断则补写该段；接地不过带反馈重试一次仍不过则 throw。
  - `async function authorSetting(prose: string): Promise<StoryCanon>` —— `saveAuthoredSetting` + `deriveCanonFromProse` + 写 `CANON_FILE` + `state.value.canon = canon` + `persistState`，返回 canon。
  - 二者加入 return 对象导出。

- [ ] **Step 1: 加 import**（文件顶部）

```typescript
import { isTruncatedJson, assertCanonGrounded } from '@/utils/canonFromProse'
import { buildStructorSystemPrompt, buildStructorUserPrompt } from '@/prompts/agents/structor'
```

- [ ] **Step 2: 新增 `deriveCanonFromProse`**（放在 `buildStoryCanon` 附近 :899 之前）

```typescript
/** 译官分段翻译一段，返回解析后的 raw 对象；截断则对该段补写一次。 */
async function structorSegment(prose: string, segment: 'protagonist' | 'secondary' | 'meta'): Promise<any> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    streamClient.reset()
    const result = await streamClient.invokeStream('Architect', {
      system: buildStructorSystemPrompt(),
      messages: [{ role: 'user', content: buildStructorUserPrompt({ prose, segment }) }],
      temperature: 0.4, maxTokens: 32768
    }, 600_000, 'auto-structor')
    if (!result.success) {
      if (cancelRequested || classifyErrorKind(result.error || '') !== 'other') {
        throw new Error(`译官调用失败（${segment}）：${result.error || '未知错误'}`)
      }
      pushLog(`译官第 ${attempt}/2 次失败（${segment}）：${result.error}`)
      continue
    }
    const cleaned = filterThinkingContent(result.content)
    if (isTruncatedJson(cleaned)) {
      pushLog(`译官输出被截断（${segment}），第 ${attempt}/2 次重试`)
      continue
    }
    const parsed = extractJsonFromText(cleaned)
    if (parsed && typeof parsed === 'object') return parsed
    pushLog(`译官输出无法解析（${segment}），第 ${attempt}/2 次重试`)
  }
  throw new Error(`译官在「${segment}」段两次均未产出可用结构（截断或不可解析）`)
}

/** 从逐字散文接地派生结构化 canon：分段翻译→合并→接地校验，不许发明。 */
async function deriveCanonFromProse(prose: string, seed: AutoNovelSeed): Promise<StoryCanon> {
  const p = await structorSegment(prose, 'protagonist')
  const s = await structorSegment(prose, 'secondary')
  const m = await structorSegment(prose, 'meta')
  const merged = {
    protagonist: p.protagonist,
    cards: [...(Array.isArray(p.cards) ? p.cards : []), ...(Array.isArray(s.cards) ? s.cards : [])],
    villainPlan: m.villainPlan,
    mysteries: m.mysteries,
    endingDirection: m.endingDirection,
  }
  const canon = coerceCanon(merged, seed)
  const grounded = assertCanonGrounded(canon, prose)
  if (!grounded.ok) {
    throw new Error(`译官派生的 canon 未接地于散文（疑似发明）：${grounded.issues.slice(0, 3).join('；')}`)
  }
  return canon
}
```

- [ ] **Step 3: 新增 `authorSetting`**（紧随其后）

```typescript
/** 砚秋定稿设定：逐字存散文圣经 + 译官派生 canon + 落盘。返回 canon 供上层做自然语言摘要。 */
async function authorSetting(prose: string): Promise<StoryCanon> {
  const text = (prose || '').trim()
  if (!text) throw new Error('设定散文为空，无法定稿')
  await saveAuthoredSetting(text)
  const seed = state.value.seed || ({ seedSentence: text.slice(0, 40), genre: '', tone: '', themes: [], targetChapters: 0, targetWordsPerChapter: 2500 } as AutoNovelSeed)
  const canon = await deriveCanonFromProse(text, seed)
  state.value.canon = canon
  await writeSharedFile(CANON_FILE, JSON.stringify(canon, null, 2))
  await persistState()
  pushLog(`设定已定稿：散文圣经 ${text.length} 字，canon ${canon.cards.length} 张卡，主角=${canon.protagonist}`)
  return canon
}
```

- [ ] **Step 4: 修 `buildStoryCanonOnce` 的截断误诊**（:927-928，让自动生成路径也不再把截断报成"缺 cards"）

```typescript
  const cleaned = filterThinkingContent(result.content)
  if (isTruncatedJson(cleaned)) {
    throw new Error(`canon 输出被截断（${cleaned.length} 字，未闭合），需重试或分段`)
  }
  const parsed = extractJsonFromText(cleaned) as any
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.cards)) {
    throw new Error(`canon 结构不符（非缺失即格式错）：${cleaned.slice(0, 160)}…`)
  }
  return coerceCanon(parsed, seed)
```

（记得在 `buildStoryCanonOnce` 顶部 import 已在 Step 1 加过 `isTruncatedJson`。）

- [ ] **Step 5: 导出**（return 对象 :2189 附近，与 `setApprovalMode` 并列）

```typescript
    authorSetting,
    deriveCanonFromProse,
```

- [ ] **Step 6: 类型检查**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit`
Expected: 无新增错误

- [ ] **Step 7: 提交**

```bash
git add src/composables/useAutoNovel.ts
git commit -F <scratchpad>   # feat(agent): 译官分段接地派生 canon + authorSetting + canon 截断误诊根治
```

---

## Task 5: start() authored 模式（不清设定、不自动生成、预载 canon）

**Files:**
- Modify: `src/composables/useAutoNovel.ts`（`start` :1914-1957）

**Interfaces:**
- Consumes: `AUTHORED_SETTING_FILE`, `CANON_FILE`。
- 行为：`start()` 开头探测 `authored_setting.md`；存在则 authored 模式——跳过 1930-1939 的"新种子清设定"、`autoBuildBible=false`、从 `CANON_FILE` 预载 `state.canon`（使 runPipeline 的 `if(!state.value.canon)` 跳过重建）。

- [ ] **Step 1: 改 `start`**（在 §"防误删备份"之后、"清新种子"之前插入探测；并调整 state 初始化）

```typescript
  // ★ authored 模式：用户已逐字定稿散文设定，管线不得清除、不得自动生成
  let authoredMode = false
  let preloadedCanon: StoryCanon | null = null
  try {
    const authored = await readSharedFile(AUTHORED_SETTING_FILE)
    if (authored && authored.trim()) {
      authoredMode = true
      const rawCanon = await readSharedFile(CANON_FILE)
      if (rawCanon && rawCanon.trim() && rawCanon.trim() !== '{}') {
        preloadedCanon = JSON.parse(rawCanon) as StoryCanon
      }
    }
  } catch { /* 无 authored 就走常规 */ }

  const prevSeedSentence = state.value.seed?.seedSentence
  let clearedForNewSeed = false
  if (!authoredMode && (options?.autoBuildBible ?? true) && prevSeedSentence && prevSeedSentence !== seed.seedSentence) {
    // ...原有清除分支保持不变...
  }
  state.value = {
    ...createInitialState(),
    seed,
    mode: resolveNovelMode(seed.targetChapters, LONG_FORM_THRESHOLD),
    autoBuildBible: authoredMode ? false : (options?.autoBuildBible ?? true),
    canon: preloadedCanon,
    retriesPerChapter: options?.retriesPerChapter ?? 3,
    reviewCanon: options?.reviewCanon ?? false,
    volumeReview: options?.volumeReview ?? false,
    approvalMode: options?.approvalMode ?? 'step',
    phase: 'building-world',
    startedAt: new Date().toISOString()
  }
  if (authoredMode) pushLog('检测到已定稿设定：管线跳过世界构建与 canon 生成，直接进入卷纲/正文')
```

- [ ] **Step 2: 类型检查**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit`
Expected: 无新增错误

- [ ] **Step 3: Rust 端 lib 测试兜底（无 Rust 改动，仅确认没碰坏）**

Run: `cargo test --lib --manifest-path src-tauri/Cargo.toml`
Expected: PASS（本刀不动 Rust，绿即可）

- [ ] **Step 4: 提交**

```bash
git add src/composables/useAutoNovel.ts
git commit -F <scratchpad>   # feat(agent): start() authored 模式——定稿设定不被清除、跳过生成、预载 canon
```

---

## Task 6: `author_setting` 工具五处同步

**Files:**
- Modify: `src/utils/agentActions.ts`（类型 :14 附近、白名单 :41、validate :94 附近）
- Modify: `src/composables/useAgentChat.ts`（executeAction :486 附近、humanizeToolName :403 附近、ACTION_TOUCHED_FILES :368 附近）
- Modify: `src/prompts/agents/concierge.ts`（工具表 :40 附近）

**Interfaces:**
- Consumes: `ctl.authorSetting`（Task 4）；`buildCanonDigest`（useAgentChat 已 import）。
- Produces: 砚秋可调用 `author_setting`，args `{ setting: string }`。

- [ ] **Step 1: agentActions.ts — 类型 + 白名单 + validate**

```typescript
// AgentActionName 联合类型里加：
  | 'author_setting'
// ACTION_NAMES 白名单里加 'author_setting'
// validateAction 的 switch 里加：
    case 'author_setting':
      return typeof args.setting === 'string' && args.setting.trim() ? null : 'author_setting 缺少 setting（散文设定全文）'
```

- [ ] **Step 2: useAgentChat.ts — executeAction 分支**（放在 `update_canon` case 附近 :486）

```typescript
    case 'author_setting': {
      const canon = await ctl.authorSetting(String(a.setting))
      const digest = buildCanonDigest({
        protagonist: canon.protagonist,
        cards: canon.cards.map(x => ({ name: x.name })),
        endingDirection: canon.endingDirection,
        mysteries: canon.mysteries?.map(m => ({ question: m.question }))
      })
      return { observation: `设定已定稿，散文原文逐字入库，并派生了角色档案：\n${digest}\n请公子过目，要改哪处直接说，无碍就发车开写。` }
    }
```

- [ ] **Step 3: useAgentChat.ts — humanizeToolName**（:403 附近，与 `set_approval_mode` 并列）

```typescript
    case 'author_setting': return '定稿设定'
```

- [ ] **Step 4: useAgentChat.ts — ACTION_TOUCHED_FILES**（:368 附近）

```typescript
  author_setting: ['authored_setting.md', 'story_canon.json'],
```

- [ ] **Step 5: concierge.ts — 工具表条目**（:40 `update_canon` 附近）

```
- author_setting：args = { setting }。你和用户把设定谈定后用它定稿：setting 传用户确认的散文设定原文（逐字，不要改写、不要润色、不要转成 JSON）。它会把散文原样存为全书圣经，并在后台派生角色档案。这是"出文件"动作，定稿后交用户过目。切记：只有用户已明确认可的设定才定稿，不要擅自替用户拍板。
```

- [ ] **Step 6: 类型检查 + 前端测试**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit` 然后 `& "node_modules/.bin/vitest.cmd" run`
Expected: 类型无新错；vitest 全绿（含 Task 1 新增）

- [ ] **Step 7: 提交**

```bash
git add src/utils/agentActions.ts src/composables/useAgentChat.ts src/prompts/agents/concierge.ts
git commit -F <scratchpad>   # feat(agent): author_setting 工具五处同步——砚秋可逐字定稿设定
```

---

## Task 7: 真机端到端 + 救回《神尸大陆》

**Files:** 无代码改动，纯验收。

- [ ] **Step 1: 构建并起带调试口的 exe**

```bash
taskkill //IM novgen.exe //F
& "node_modules/.bin/vite.cmd" build
cargo build --release --manifest-path src-tauri/Cargo.toml
```
然后 PowerShell：`$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9223'` 后 `Start-Process src-tauri/target/release/novgen.exe`

- [ ] **Step 2: CDP 驱动定稿流**

新会话里让砚秋走：贴一段短散文设定（含明确主角名，如"莱娜·灰帽"）→ 触发 `author_setting`。
断言（读 `D:\Omni-Factory\shared_workspace`）：
- `authored_setting.md` 内容 == 贴入原文（逐字）。
- `story_canon.json` 的 `protagonist` == 散文里的主角名（**不是** "林渊/苏娅/观测者碎片"）；`cards` 非空且卡名均在散文中。
- 对话里只出现自然语言摘要，**无 JSON**。

- [ ] **Step 3: 发车只写正文**

set_seed（600 章、tomato）→ 确认发车。断言 `auto_novel_state.json`：phase 未走 `building-world`/`building-canon`（跳过），日志含"检测到已定稿设定"，进入卷纲/写章。

- [ ] **Step 4: 救回《神尸大陆》**

用 v2.0 全文（`agent_chat_c-1783786596829-avv9g.json` 消息 181）走 Step 2-3。断言 canon 主角为"莱娜·灰帽"、圣经注入含神尸/领恩/洋葱原文、首章不泄底（前期无神尸直指词汇——沿用连贯性 sanity check）。

- [ ] **Step 5: 记录验收结果**，若有偏差回到对应 Task 修复。

---

## Self-Review（写完自检）

- **Spec coverage**：§3.1 圣经注入→Task3；§3.2 译官派生→Task2+4；§3.3 截断根治→Task1+4；§3.4 发车不清→Task5；§4 工具→Task6；§5 救回→Task7。全覆盖。
- **Placeholder scan**：无 TBD/TODO；每个代码步给了完整代码；提交信息为占位 `<scratchpad>`（因 PowerShell 中文提交坑，执行时写入 scratchpad 文件用 `git commit -F`，正文已给）。
- **Type consistency**：`isTruncatedJson`/`assertCanonGrounded`/`deriveCanonFromProse`/`authorSetting`/`saveAuthoredSetting`/`buildStructorSystemPrompt`/`buildStructorUserPrompt`/`AUTHORED_SETTING_FILE` 全程一致；`author_setting`（工具名）贯穿五处一致。
