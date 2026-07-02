# 长篇管线 P0 修复 + 全项目优化路线图

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 800 章 × 2500 字长篇能真的走长篇管线跑通（mode 正确、不静默截断、bible/档案师失败不静默降级），并给出后续 P1/P2 优化路线。

**Architecture:** 修复集中在 `src/composables/useAutoNovel.ts` 的管线状态机。可测的判定逻辑抽成纯函数 `src/utils/autoNovelGuards.ts`（带 vitest），IPC 重逻辑留在 composable 里不测（遵守项目 CLAUDE.md §5.5）。

**Tech Stack:** Vue 3 + TypeScript composable / vitest / Tauri 2（Rust 端本计划不动）。

> **执行状态（2026-07-03）**：Task 0-6 代码部分全部完成，commit 依次为
> 7b862ab / ea10d37 / 3b16676 / ef54339 / 605b5f8 / 09e6d4c。
> 与计划的偏差：① 本机 npm/npx 损坏，所有命令改用 `node_modules/.bin/*.cmd` 直调；
> ② `callArchivist` 原实现失败 return null（不 throw），Task 4 顺带改为 throw，
> 否则余额耗尽进不了 insufficient-balance 分支；③ 补了缺失的 `src/env.d.ts`。
> **未完成**：Task 5 Step 3-4 的 8 章冒烟（需用户在 tauri dev 里手动跑）+ Task 5 Step 5 可选余额演练。

## Global Constraints

- IPC 必须走 `@/api/ipc`，禁止 raw `invoke`
- 写盘走 `writeSharedFile`（前端）/ `atomic_write`（Rust）
- 颜色只用 CSS 变量（`var(--paper)` 等），不硬编码 hex
- 新纯函数 utils 必须带同名 `.spec.ts` vitest
- commit 用 conventional 前缀，body 写 why，结尾 `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`
- **绝不 `git push`**（用户自己 push）
- 不清除 / 不改 keyring：`omni-factory / minimax_api_key` + `deepseek_api_key`
- `MINIMAX_BASE_URL` 保持 `https://api.minimaxi.com/v1`
- 改完可直接 `taskkill //IM omni-factory.exe //F` → vite build → cargo build --release → 启动新 exe（用户已授权）

## 侦察结论（2026-07-02，本计划依据的代码事实）

- 工作区有**未提交**改动：`useAutoNovel.ts`（`classifyErrorKind` + insufficient-balance 全链路）+ `AutoNovel.vue`（黄色余额卡片 + 章数上限 1000）+ `CLAUDE.md`。diff 已审阅，质量 OK，Task 0 直接提交。
- **CLAUDE.md §7.4-3 已过时**：`buildBibleFromSeed`（`useAutoNovel.ts:317`）**已经**在用 `extractJsonFromText` 宽容解析，且 `worldbuilder.ts` prompt 已明确禁止 markdown 包裹。真正剩余问题是：失败后**静默降级为无 bible**（`useAutoNovel.ts:673-676`）且**无重试**。Task 3 据此设计，执行时顺手更新 CLAUDE.md §7.4。
- 行号基于**含未提交改动**的工作区：`start()` 在 989-1003；短篇 `callArchitect` 调用在 708-711；长篇卷纲 totalPlanned 在 698-700；bible 降级 catch 在 673-676；档案师块在 902-918。
- 主管线外层 catch（942-955）已会把 rethrow 上来的错误按 `classifyErrorKind` 分流到 `insufficient-balance` / `error` —— Task 3/4 里"余额类错误直接 rethrow"即可复用，不要重复写分流。

---

### Task 0: 提交前一会话遗留的未提交改动

**Files:**
- Commit: `src/composables/useAutoNovel.ts`、`src/views/AutoNovel.vue`、`CLAUDE.md`

**Interfaces:**
- Produces: `classifyErrorKind(msg: string): 'insufficient-balance' | 'auth' | 'other'`（已 export，后续 Task 3/4 依赖）

- [ ] **Step 1: 确认工作区只有预期的三个文件改动**

Run: `git status --short`
Expected: `M CLAUDE.md`、`M src/composables/useAutoNovel.ts`、`M src/views/AutoNovel.vue`（`?? .claude/` 不要加进 commit）

- [ ] **Step 2: 跑类型检查确认改动能编译**

Run: `npx vue-tsc --noEmit`
Expected: 无错误退出

- [ ] **Step 3: 提交**

```bash
git add CLAUDE.md src/composables/useAutoNovel.ts src/views/AutoNovel.vue
git commit -m "feat(auto): insufficient-balance pause + resume, chapter cap 1000

余额/额度耗尽是长篇跑批最常见的中断原因。之前会走 error 分支并把
当前章 mark error，续跑不干净。现在 classifyErrorKind 识别 402 /
insufficient_balance / 余额不足 等关键词，直接暂停整条管线，UI 出
黄色卡片，充值后一键续跑。auth 类错误同样不再无意义重试。

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 1: 纯函数守卫 `autoNovelGuards.ts`（mode 判定 + 大纲覆盖率断言）

**Files:**
- Create: `src/utils/autoNovelGuards.ts`
- Test: `src/utils/autoNovelGuards.spec.ts`

**Interfaces:**
- Produces:
  - `resolveNovelMode(targetChapters: number, threshold: number): 'short' | 'long'`
  - `assertOutlineCoverage(flatCount: number, targetChapters: number): void`（不达标 throw `Error`）
- Consumes: 无（纯函数，零依赖）

- [ ] **Step 1: 写失败的测试**

```ts
// src/utils/autoNovelGuards.spec.ts
import { describe, it, expect } from 'vitest'
import { resolveNovelMode, assertOutlineCoverage } from './autoNovelGuards'

describe('resolveNovelMode', () => {
  it('等于阈值及以下走短篇', () => {
    expect(resolveNovelMode(30, 30)).toBe('short')
    expect(resolveNovelMode(3, 30)).toBe('short')
  })
  it('超过阈值走长篇', () => {
    expect(resolveNovelMode(31, 30)).toBe('long')
    expect(resolveNovelMode(800, 30)).toBe('long')
  })
})

describe('assertOutlineCoverage', () => {
  it('达到目标 80% 不抛', () => {
    expect(() => assertOutlineCoverage(640, 800)).not.toThrow()
    expect(() => assertOutlineCoverage(36, 36)).not.toThrow()
    expect(() => assertOutlineCoverage(24, 30)).not.toThrow() // 恰好 80%
  })
  it('低于 80% 抛错，消息含实际章数和目标', () => {
    expect(() => assertOutlineCoverage(36, 800)).toThrow(/36.*800/)
    expect(() => assertOutlineCoverage(23, 30)).toThrow()
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run src/utils/autoNovelGuards.spec.ts`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 最小实现**

```ts
// src/utils/autoNovelGuards.ts
/**
 * 自动模式管线的守卫纯函数。
 * 背景：v0.5.1 前 start() 永远 mode='short'，且编剧静默截断章数
 * （用户要 800 章实际拿到 36 章还显示"完成"）。
 */
export function resolveNovelMode(targetChapters: number, threshold: number): 'short' | 'long' {
  return targetChapters > threshold ? 'long' : 'short'
}

export function assertOutlineCoverage(flatCount: number, targetChapters: number): void {
  const minimum = Math.ceil(targetChapters * 0.8)
  if (flatCount < minimum) {
    throw new Error(
      `编剧只规划了 ${flatCount} 章，低于目标 ${targetChapters} 章的 80%（至少 ${minimum} 章）。` +
      `拒绝静默截断——请点重试，或降低章数目标。`
    )
  }
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run src/utils/autoNovelGuards.spec.ts`
Expected: PASS（6 tests）

- [ ] **Step 5: 提交**

```bash
git add src/utils/autoNovelGuards.ts src/utils/autoNovelGuards.spec.ts
git commit -m "feat(auto): outline coverage + mode resolution guards

为修 mode 永远 short 和编剧静默截断两个 P0 bug 铺路：把可测的
判定逻辑抽成纯函数，管线接入见后续 commit。

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 2: 接入守卫 —— 修 mode bug + 大纲截断 throw

**Files:**
- Modify: `src/composables/useAutoNovel.ts:989-1003`（start）、`:708-711`（短篇大纲）、`:698-700`（长篇卷纲）

**Interfaces:**
- Consumes: Task 1 的 `resolveNovelMode` / `assertOutlineCoverage`
- Produces: `start()` 后 `state.value.mode` 正确反映目标章数

- [ ] **Step 1: 顶部 import**

```ts
import { resolveNovelMode, assertOutlineCoverage } from '@/utils/autoNovelGuards'
```

- [ ] **Step 2: `start()` 设 mode（989-1003 处）**

```ts
    state.value = {
      ...createInitialState(),
      seed,
      mode: resolveNovelMode(seed.targetChapters, LONG_FORM_THRESHOLD),
      autoBuildBible: options?.autoBuildBible ?? true,
      retriesPerChapter: options?.retriesPerChapter ?? 3,
      // phase 会在 runPipeline 的第一步内根据是否有 bible 决定
      phase: 'building-world',
      startedAt: new Date().toISOString()
    }
    pushLog(`启动自动模式（${state.value.mode === 'long' ? '长篇' : '短篇'}管线）：${seed.seedSentence.slice(0, 40)}`)
```

- [ ] **Step 3: 短篇大纲后断言（708-711 处，赋 totalChapters 之前）**

```ts
      state.value.outline = await callArchitect(seed, profileText, bibleText)
      const flatCount = flattenChapters(state.value.outline).length
      assertOutlineCoverage(flatCount, seed.targetChapters)
      pushLog(`大纲完成：${state.value.outline.acts.length} 卷、${flatCount} 章`)
      state.value.totalChapters = flatCount
```

- [ ] **Step 4: 长篇卷纲后同样断言（698-700 处）**

```ts
        const totalPlanned = state.value.volumes.reduce((s, v) => s + v.chapters_target, 0)
        assertOutlineCoverage(totalPlanned, seed.targetChapters)
        state.value.totalChapters = totalPlanned
```

- [ ] **Step 5: 类型检查 + 全量前端测试**

Run: `npx vue-tsc --noEmit; if ($?) { npx vitest run }`
Expected: 都通过（断言 throw 会被 runPipeline 外层 catch 接住转 error/insufficient-balance，无需新增处理）

- [ ] **Step 6: 提交**

```bash
git add src/composables/useAutoNovel.ts
git commit -m "fix(auto): set long mode from targetChapters; reject truncated outlines

P0 修复。此前 start() 永远 mode='short'：用户选 800 章，UI 说长篇
模式已启用，实际走短篇路径（无卷纲/无档案师/无世界状态），编剧被
迫处理 800 章时静默截成 ~36 章跑完。现在 mode 由 targetChapters
判定，大纲展平章数 < 目标 80% 直接 throw 进 error 分支让用户重试，
不再烧钱产出会漂的截断稿。

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 3: 世界构建师重试 + 长篇禁止静默降级

**Files:**
- Modify: `src/composables/useAutoNovel.ts:297-345`（buildBibleFromSeed）、`:664-678`（调用方 catch）
- Modify: `CLAUDE.md` §7.4（划掉过时的 bug 3 描述）

**Interfaces:**
- Consumes: 已存在的 `classifyErrorKind`（Task 0 提交的）、`extractJsonFromText`
- Produces: `buildBibleFromSeed` 语义不变（成功返回 bible 文本，失败 throw），但内部多一次重试

- [ ] **Step 1: 把现有函数体改名为 `buildBibleOnce`，外面包重试**

现有 `buildBibleFromSeed`（297-345）整体改名 `buildBibleOnce`（签名不变），在其上方新增：

```ts
async function buildBibleFromSeed(seed: AutoNovelSeed): Promise<string> {
  let lastErr = ''
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return await buildBibleOnce(seed)
    } catch (e: any) {
      lastErr = e?.message || String(e)
      // 余额/认证类错误重试没意义，直接抛给主管线分流
      if (classifyErrorKind(lastErr) !== 'other') throw e
      pushLog(`世界构建师第 ${attempt}/2 次失败：${lastErr}`)
    }
  }
  throw new Error(`世界构建师两次尝试均失败：${lastErr}`)
}
```

- [ ] **Step 2: 调用方 catch 改为"长篇必须有 bible"（673-676 处）**

```ts
      } catch (e: any) {
        if (state.value.mode === 'long') {
          // 长篇 bible 是 chronicler 连贯性的关键依赖，静默降级会漂书
          throw new Error(`世界构建师失败（长篇不允许无 bible 继续）：${e?.message || e}`)
        }
        pushLog(`世界构建师失败：${e?.message || e}（短篇降级：不注入 bible 继续跑）`)
        bibleText = ''
      }
```

- [ ] **Step 3: 更新 CLAUDE.md §7.4 第 3 条**

把"世界构建师 JSON 解析失败率高"条目改写为已修状态：注明解析早已走 `extractJsonFromText`、本次补的是重试 + 长篇禁止降级。

- [ ] **Step 4: 类型检查**

Run: `npx vue-tsc --noEmit`
Expected: 通过

- [ ] **Step 5: 提交**

```bash
git add src/composables/useAutoNovel.ts CLAUDE.md
git commit -m "fix(auto): retry worldbuilder once; long mode requires bible

P0 修复。bible 解析本就走 extractJsonFromText 宽容抽取（CLAUDE.md
§7.4-3 记录过时，已更正），真正的坑是失败后静默降级为无 bible 继续
跑——短篇勉强能忍，长篇等于放弃全部连贯性保障。现在偶发失败先重试
一次；长篇模式下仍失败就停管线报错，绝不带病开写 800 章。

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 4: 档案师重试 + 连续失败熔断 + 世界状态写盘失败传染

**Files:**
- Modify: `src/composables/useAutoNovel.ts:902-918`（章循环内档案师块）+ runPipeline 循环前声明计数器

**Interfaces:**
- Consumes: `callArchivist`（已存在，573 行）、`classifyErrorKind`、`writeSharedFile`
- Produces: 连续 3 章档案师失败 → 主管线 throw（外层 catch 自动分流 error/insufficient-balance）；`writeSharedFile('world_state.json', …)` 失败不再被吞

- [ ] **Step 1: runPipeline 章循环开始前声明计数器**

在 `let flat = flattenChapters(outline)`（731 行附近）之后加：

```ts
    let consecutiveArchivistFailures = 0
```

- [ ] **Step 2: 替换 902-918 的档案师块**

```ts
        // 长篇：每章后跑档案师更新世界状态
        if (isLong) {
          const prevWorldText = state.value.worldState
            ? JSON.stringify(state.value.worldState, null, 2)
            : ''
          let nextWorldState: Awaited<ReturnType<typeof callArchivist>> | null = null
          let archErr = ''
          for (let attempt = 1; attempt <= 2; attempt++) {
            try {
              nextWorldState = await callArchivist(i + 1, chapter.title, written.body, prevWorldText)
              break
            } catch (e: any) {
              archErr = e?.message || String(e)
              // 余额/认证类直接抛给主管线分流（进 insufficient-balance 暂停）
              if (classifyErrorKind(archErr) !== 'other') throw e
              pushLog(`档案师第 ${attempt}/2 次失败：${archErr}`)
            }
          }
          if (nextWorldState) {
            state.value.worldState = nextWorldState
            // 写盘失败必须传染到主管线：世界状态丢了，后面每一章都在陈旧状态上漂
            await writeSharedFile('world_state.json', JSON.stringify(nextWorldState, null, 2))
            await persistState()
            consecutiveArchivistFailures = 0
            pushLog('世界状态已更新')
          } else {
            consecutiveArchivistFailures++
            state.value.errors = [...state.value.errors, `第${i + 1}章档案师失败：${archErr}`]
            if (consecutiveArchivistFailures >= 3) {
              throw new Error(
                `档案师连续 ${consecutiveArchivistFailures} 章失败，世界状态已陈旧，` +
                `继续写会漂——暂停管线。最后错误：${archErr}`
              )
            }
            pushLog(`档案师失败（连续 ${consecutiveArchivistFailures} 次，满 3 次熔断）：${archErr}`)
            await persistState()
          }
        }
```

注意：旧代码的整块 `try { … } catch { pushLog('不影响主管线') }` 删掉——吞错就是 bug 本体。

- [ ] **Step 3: 类型检查 + 全量测试**

Run: `npm run check`
Expected: 通过（vue-tsc + vitest + cargo）

- [ ] **Step 4: 提交**

```bash
git add src/composables/useAutoNovel.ts
git commit -m "fix(auto): archivist retry + circuit breaker; world_state write failures propagate

P0/P1 修复。档案师失败原先静默 log 一行继续，world_state 写盘失败
同样被吞——800 章长篇里世界状态一旦陈旧，之后每章都在漂，用户对
连贯性零容忍（正确性 > 连贯性 > 速度 > 成本）。现在偶发失败重试
一次，连续 3 章失败熔断停管线，写盘失败直接传染到主管线报错。

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

### Task 5: 长篇 8 章 mini 端到端冒烟（dev 阈值覆盖）

**Files:**
- Modify: `src/composables/useAutoNovel.ts:94`（LONG_FORM_THRESHOLD）

**Interfaces:**
- Produces: dev 模式下可用 `localStorage.setItem('omni.dev.longformThreshold', '5')` 把长篇阈值降到 5，让 8 章种子走完整长篇管线

- [ ] **Step 1: 阈值支持 dev-only 覆盖（94 行处）**

```ts
export const LONG_FORM_THRESHOLD = (() => {
  // dev 冒烟专用：8 章 mini 长篇也能走卷纲/档案师全链路，release 构建恒为 30
  if (import.meta.env.DEV) {
    const override = Number(localStorage.getItem('omni.dev.longformThreshold'))
    if (Number.isFinite(override) && override >= 3) return override
  }
  return 30
})()
```

- [ ] **Step 2: 类型检查后提交**

Run: `npx vue-tsc --noEmit`

```bash
git add src/composables/useAutoNovel.ts
git commit -m "test(auto): dev-only long-form threshold override for cheap e2e smoke

跑一次真 800 章冒烟要烧几十美元；阈值降到 5 后 8 章种子即可把
卷纲/卷展开/档案师/世界状态/续跑全链路走一遍。仅 import.meta.env.DEV
生效，release 恒为 30。

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

- [ ] **Step 3: 起 dev 壳跑冒烟**

Run: `npm run tauri dev`（必须 tauri dev，纯 `npm run dev` 没有 IPC）
在 devtools console：`localStorage.setItem('omni.dev.longformThreshold', '5')`，刷新。
`/auto` 起手表单：种子随意一句 ≥10 字、章数 **8**、单章字数 1000。

- [ ] **Step 4: 冒烟核对清单（逐项看日志 + 共享工作区文件）**

- [ ] 日志出现"长篇模式：卷纲编剧起手"（证明 mode='long' 生效）
- [ ] 卷纲完成后有"第 N 卷章纲展开完成"（lazy 展开生效）
- [ ] 每章后出现"世界状态已更新"，`world_state.json` mtime 逐章刷新
- [ ] `studio_bible.json` 存在且非空（worldbuilder 成功或重试后成功）
- [ ] 写到第 3-4 章时点"暂停"，关掉应用重开 → "继续"按钮亮 → 续跑到完成
- [ ] 完成后阅读器能打开整本，`auto_novel_state.json` 里 `mode: "long"`

- [ ] **Step 5: （可选，如余额允许）真实余额中断演练**

把 provider 换到一个余额将尽的 key 跑几章，确认黄色 insufficient-balance 卡片出现且续跑干净。余额不允许就跳过——逻辑已在 Task 0 的 diff 里审过。

---

### Task 6: 收尾验证 + 重建 exe

- [ ] **Step 1: 全量检查**

Run: `npm run check`
Expected: vue-tsc / vitest / cargo test 全绿

- [ ] **Step 2: 对照 CLAUDE.md §0 验收清单**

- [ ] `start()` 根据 targetChapters 正确设 mode（Task 2）
- [ ] 截断超 20% 会 throw 不静默（Task 2）
- [ ] worldbuilder 宽容解析 + 重试（本就宽容 + Task 3）
- [ ] insufficient-balance 黄卡 + 续跑（Task 0 提交）
- [ ] 章数上限 1000（Task 0 提交）
- [ ] 8 章 mini 端到端全链路（Task 5）

- [ ] **Step 3: 重建并启动新 exe（用户已授权）**

```powershell
taskkill /IM omni-factory.exe /F
& "node_modules/.bin/vite.cmd" build
cd src-tauri; cargo build --release; cd ..
Start-Process src-tauri/target/release/omni-factory.exe
```

---

## 后续路线图（P1/P2 —— 各自单独出 plan 再动手，本文档只锁优先级与入口）

按用户价值排序（连贯性 > 稳定性 > 体验 > 代码健康），每项动手前用 writing-plans 出独立计划：

**P1-a Chronicler 跨章一致性输入位**（连贯性收益最大）
`prompts/agents/chronicler.ts` + `useAutoNovel.ts::callChronicler`：把 `worldState` 里的关键冲突项（人物位置/存亡/关键物品）显式列成"本章必须对得上的事实清单"注入 user prompt，而不是整段 JSON 一贴了之。改完跑 Task 5 同款 8 章冒烟做连贯性 sanity check。

**P1-b `auto_novel_state.json` 瘦身**（800 章 5-10 MB 会拖慢每章 persistState）
方案 a 优先：每章 `content` 单独落盘 `chapters/ch_0001.json`，state 只存章目 + 摘要 + wordCount；需要新 Rust 命令（走 §5.1 四步）+ 阅读器/精修读取路径适配 + 老 state 迁移逻辑。这是 P1 里唯一动 Rust 的，单独出 plan。

**P1-c 精修工厂章节列表虚拟滚动**（800 章 v-for 卡死）
`RefineryControl.vue`（1028 行）。不引新依赖的话手写窗口化（容器固定高 + 只渲染可视区 ±10 项）；若想用 `vue-virtual-scroller` 需先问用户（新依赖红线）。

**P1-d 卷纲预演 gate（可选开关）**
`AutoNovel.vue` 起手表单加 checkbox"卷纲出来先给我看"；`useAutoNovel.ts` 加 phase `'awaiting-outline-approval'`，卷纲完成后停住，UI 列 15 卷梗概 + "按此开写"/"重出卷纲"。

**P1-e 成本显示接真实 tokens**
`stores/project.ts::apiUsage` 已有数据，`AutoNovel.vue` 进度卡把硬编码估算换掉。

**P2-a 错误消息 helper**
`export function errMsg(e: unknown): string` 放 `utils/`（带测试），全局替换 `e?.message || String(e)`（useAutoNovel 内约 10 处 + useProduction 等）。收益小但每次都顺手，建议夹在任何 P1 计划里做。

**P2-b ChapterRenderer.vue 拆分**（5407 行）
先把全文细纲面板的 ~8 个 ref 抽 `composables/usePlanAnalysis.ts`，UI 后抽。高风险低收益，放最后。

**P2-c useProduction.ts SceneRunner**（startProduction 400 行主循环）
设计 SceneRunner 类收拢场景状态。同上，放最后。

**P2-d Rust `provider_for_role` 表驱动**
`factory_config.rs` 兜底 if-else 链 → `const` 查找表 + `#[cfg(test)]` 快照测试。

---

## Self-Review 记录

- 覆盖检查：CLAUDE.md §0 P0 五条全部映射到 Task 0-6；验收清单六条在 Task 6 Step 2 逐项对应。✓
- §7.4-3（worldbuilder JSON）经代码核实已过时，Task 3 改为修真实剩余问题（无重试 + 静默降级），并含更新 CLAUDE.md 的步骤。✓
- 类型一致性：`resolveNovelMode`/`assertOutlineCoverage` 签名在 Task 1 定义、Task 2 消费一致；`classifyErrorKind` 来自 Task 0 提交的现有代码。✓
- 无占位符：所有代码步骤含完整代码。P1/P2 明确标注"单独出 plan"，不属于本计划的执行范围。✓
