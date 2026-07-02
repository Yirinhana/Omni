# CLAUDE.md — Omni-Factory 项目 Claude Code 记忆

这个文件面向未来的 Claude Code 会话（也包括我自己继续跑这个项目时）。
读完你应该在 5 分钟内知道：这个 app 是什么、代码住在哪里、按什么规矩改、
下一步能干什么。**不看完不要动大改。**

---

## 0. 使命简报（新会话第一屏读这个）

### 用户是谁 / 想干嘛

一个人自用。想扔一句话种子给 app，让它**完全自动**生产**80 万 - 200 万字**的长篇网文
（**800 章 × 2500 字**是明确的目标场景），中途没人监督。用户是资深网文读者/作者，
对连贯性极度敏感 —— "第 30 章说他在东海，第 32 章突然到了西北"这种漂移直接弃书。

### 现在的痛点（v0.5.1 起点）

选 800 章的时候：
1. `mode` 永远是 `'short'`（bug），跳过了长篇管线所有连贯性保障
2. 短篇编剧被要求 800 章，**静默**截断成 36 章，前端不知情继续跑完
3. 世界构建师 JSON 有时解析失败，直接降级为无 bible 继续跑
4. 三个 bug 叠加 → 用户以为跑的是"史诗长篇 + 完整世界观 + 档案师维护连贯性"，
   实际得到"没有 bible + 一次性 flat outline + 没档案师"的 36 章短篇。**烧了钱**，
   拿到会漂的破稿子。

详细定位在 §7.4 P0 列表里。

### 你（下一个会话）的使命

按下面这个优先级**从上到下**重构 / 优化：

**P0 — 让 800 章长篇能真的跑通并且不漂**

- 修 `useAutoNovel.ts` §7.4 三个 bug（mode / 静默截断 / worldbuilder JSON）
- 前一个会话有**未提交**的余额检测和章数上限改动（`useAutoNovel.ts` + `AutoNovel.vue`），
  接着提交，别重复实现
- 长篇管线跑一次 800 章的**端到端冒烟**（可以先 8 章 mini 版）—— 卷纲 / 卷展开 / 每章
  chronicler+archivist / 世界状态 / 续跑 / 余额中断，全链路走过一遍
- 加断言：`outline.acts` 展平章数 ≥ target × 0.8，不满就 throw
- 加断言：`worldState` 从 archivist 每章拿到就必须**成功写盘**，写盘失败要传染到主管线（现在
  静默 log 一行就继续，长期不行）

**P1 — 长篇质量与稳定性**

- Chronicler prompt 加 "cross-chapter 一致性检查"输入位（当前只塞最近 3 章摘要 +
  世界状态，让 Chronicler 显式列出"本章要点必须与世界状态里的 X 冲突项对得上"）
- Archivist 失败要 retry（现在 silent degrade —— 见 `useAutoNovel.ts` 863-875）
- 精修工厂章节列表用虚拟滚动（800 章 v-for 会卡死）
- `auto_novel_state.json` 800 章后可能有 5-10 MB，考虑：
  - a) 每章 `content` 单独落盘，state 只存章目 + 摘要
  - b) 或至少 gzip 序列化
- 起手表单加"预演一下卷纲"gate（可选，跑完卷纲让用户看 15 卷梗概再决定要不要按下写正文）
- 成本显示用真实 tokens（`stores/project.ts::apiUsage`）而不是硬编码估算

**P2 — 代码健康度（有余力再做）**

- `ChapterRenderer.vue`（~5900 行）拆分：状态先抽到 store / composable，再抽 UI
- `useProduction.ts`（~1850 行）里 `startProduction` + `directorParseScenes` 抽 `SceneRunner` 类
- 移除 `any`，特别是 error 处理的 `catch (e: any)` 里的 `e.message || String(e)` 到处重复 → 抽 helper
- Rust 端 provider 路由 `factory_config.rs::provider_for_role` 的兜底大 if-else 链能不能表驱动

**P2.5 — 需要新加的组件 / 视图 / composable**

大胆加，遵守 §5 的硬规矩。文件多没关系，单文件小易改。

### 不许动的东西（硬红线）

- IPC 必须走 `@/api/ipc`（`src/api/ipc.ts`），不要 raw `invoke`
- 写盘必须 `atomic_write`（Rust 端）/ `writeSharedFile`（前端）
- 主题变量 `var(--paper)` / `var(--ink)` / `var(--accent)` 等，不硬编码 hex
- Rust 日志走 `tracing`，不用 `eprintln!`
- 用户已在 Windows 凭据管理器存了 `omni-factory / minimax_api_key`（Token Plan 125字符）+
  `deepseek_api_key`（35字符），**别清除**、别改 keyring service 名
- `MINIMAX_BASE_URL` 是 `api.minimaxi.com/v1`（Token Plan），**别改回** `api.minimax.chat/v1`

### 你被授权做的事

- 直接改任何 P0/P1/P2 相关代码，不用挨个问
- **每次改完代码，直接 `taskkill //IM omni-factory.exe //F` → `vite build` →
  `cargo build --release` → `Start-Process` 新 exe**（用户明确授权，见 memory
  `feedback_kill_rebuild_relaunch.md`）—— 就算用户正在用，checkpoint 会救进度
- 加新的 utils / composables / views 大胆加
- 拆大文件大胆拆
- 修 prompt 大胆改（但 chronicler / archivist / worldbuilder 改动要跑连贯性 sanity check）
- 加 vitest / cargo test 大胆加（`utils/` 下纯函数**必须**带测）

### 你需要问用户才能做的事

- `git push` / force-push / delete branch / rebase main
- 引入新的重量级依赖（新增 npm 包 / Rust crate）
- 改 API key（key 已经配好，别碰）
- 改架构级决策（例如"改用中间件网关代替直连 API"）

### 验收标准

一句话：**跑一次 800 章 × 2500 字，卷纲展开、每章档案师、续跑、余额中断全走过一遍，
结束能读完不漂**。

具体检查：

- [ ] `npm run check` 通过
- [ ] 端到端跑 8 章 mini 长篇没报错、有 world_state.json 更新、有卷纲
- [ ] `useAutoNovel.ts::start()` 根据 `targetChapters` 正确设 mode
- [ ] 短篇编剧输出被截断超过 20% 会 throw 不静默
- [ ] worldbuilder 输出解析用宽容抽取（不是裸 `JSON.parse`）
- [ ] `insufficient-balance` 状态在 UI 有黄色卡片 + 续跑正常
- [ ] 章节上限是 1000，UI 上确认能选 800

### 交付形式

改一批 commit 一批，每个 commit conventional 前缀，body 说清楚 why 而不是 what，
尾巴带 `Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>`（换成你自己的名字）。
不要一次性 200 文件的巨大 commit。

**别 `git push`**。用户会自己 push。

---

## 1. 项目是什么

**Omni-Factory** 是一个 Tauri 2 + Vue 3 桌面应用，把一句话故事种子扩成
完整长篇网文的**自动生成器**（v0.4.0+ 起是自动模式为主，精控为辅）。

**两种模式并存**：

| 模式 | 入口路由 | 什么时候用 |
|------|---------|-----------|
| **自动模式（一键）** | `/auto` | 一句话进 → 后台跑完整管线 → 回来看整本。默认路径，Dashboard 首屏引流 |
| **精控模式（高级）** | `/studio` → `/script` → `/publishing` → `/refinery` | 已有设定/大纲想手动过每一章；或想让 AI 角色互相演戏（走 `/production`）出高质量对白 |

**核心命题**（写代码前记住这个）：
- 用户扔一句话，我们要 **默默** 帮他把设定圣经、卷纲、章纲、正文全弄出来
- 中途关应用要能 **续跑**，不能从头
- 长篇（>30 章）要走 **两级大纲 + 世界状态摘要** 才能不崩

---

## 2. 目录地图

```
E:\Omni-Factory-UI\
├── src/                       # Vue 3 前端
│   ├── views/
│   │   ├── Dashboard.vue      # 案头 · 首页大朱砂框引流 /auto
│   │   ├── AutoNovel.vue      # 一键生成主视图（v0.4.0+）
│   │   ├── NovelStudio.vue    # 创作中台（含 StudioBibleEditor 组件）
│   │   ├── phase1/            # 剧本工厂（对抗审核）
│   │   ├── phase3/            # 演绎工厂（精控独有，AI 角色互演）
│   │   ├── rendering/         # 出版工厂（ChapterRenderer.vue，超大文件）
│   │   ├── refinery/          # 精修工厂
│   │   ├── reader/            # 阅读器
│   │   ├── ProjectHealth.vue  # 校勘（审阅队列 + 健康度）
│   │   ├── FactoryConfig.vue  # 设色 · 模型路由配置
│   │   ├── Settings.vue       # 预算 / API key / 单章硬预算
│   │   └── ...
│   ├── composables/
│   │   ├── useAutoNovel.ts    # ★ 自动模式核心管线（v0.5.0 长篇支持）
│   │   ├── useAgentStream.ts  # SSE 流式调用 + 自愈重试 + 思考过滤
│   │   ├── useProduction.ts   # 演绎工厂状态与 orchestrator（1800+ 行，还在拆）
│   │   └── useResizable.ts    # 面板拖拽
│   ├── components/            # 抽取出来的可复用组件
│   │   ├── modal.css          # 共享 modal chrome 样式
│   │   ├── ChapterDiffModal.vue
│   │   ├── EditChapterModal.vue
│   │   ├── InterventionModal.vue
│   │   ├── WritingSettingsModal.vue
│   │   ├── ForeshadowingPanel.vue
│   │   └── StudioBibleEditor.vue
│   ├── api/
│   │   ├── ipc.ts             # ★ 唯一允许的 Tauri invoke 出口（类型化）
│   │   └── llm.ts             # invokeAgent / invokeAgentStream 兼容层
│   ├── stores/
│   │   ├── project.ts         # 项目状态 + 按章成本 + 单章硬预算
│   │   ├── factoryConfig.ts   # 每个角色的 provider/model/temp
│   │   └── agent.ts           # 角色元信息（icon/color/displayName）
│   ├── prompts/agents/        # 所有 prompt builder（纯字符串函数）
│   │   ├── seed.ts            # buildArchitect* — 短篇总编剧
│   │   ├── chronicler.ts      # 史官 system message（含番茄风约束）
│   │   ├── director.ts        # 演绎工厂 orchestration
│   │   ├── adversarial.ts     # 剧本工厂对抗
│   │   ├── worldbuilder.ts    # 世界构建师（v0.4.1+，一键模式自动跑）
│   │   └── longform.ts        # ★ 长篇专用（v0.5.0）：卷纲编剧 + 卷章展开 + 档案师
│   ├── utils/                 # 纯函数 utilities（都有 vitest）
│   │   ├── productionParsers.ts       # 场景/角色解析 + filterThinkingContent
│   │   ├── productionSnapshot.ts      # 演绎状态序列化（Map⇄Object 等）
│   │   ├── productionFormatters.ts    # role→中文、score→css 等纯格式化
│   │   ├── sceneAuditParser.ts        # 审核输出解析 + extractJsonFromText
│   │   ├── projectHealth.ts           # 健康度规则 + 审阅队列
│   │   ├── novelStudioArchitecture.ts # 项目画像 + 设定圣经类型 + 6 大 stage
│   │   └── diff.ts                    # LCS 段落 diff（章节版本对比用）
│   ├── router/index.ts        # 10 条路由（`/auto` 是 v0.4.0 加的）
│   ├── App.vue                # 顶栏 + 主题切换 + workflow bar
│   └── types/index.ts         # 共享类型（Outline / Character / Chapter 等）
│
├── src-tauri/                 # Rust 后端
│   ├── src/
│   │   ├── lib.rs             # 只剩 215 行 · run() + init_tracing + 少量命令
│   │   ├── llm.rs             # ★ 所有 LLM/streaming/orchestrate 命令
│   │   ├── state.rs           # 共享工作区路径 + atomic_write + 状态文件命令
│   │   ├── keys.rs            # API key 加载（env → keychain → 文件）
│   │   ├── search.rs          # DuckDuckGo 搜索
│   │   └── factory_config.rs  # 角色-模型路由
│   ├── Cargo.toml             # tracing / keyring / reqwest / regex
│   └── tauri.conf.json        # productName / version（发布时同步）
│
├── docs/
│   ├── ENGINEERING.md         # CI · tracing · unified check · 密钥
│   ├── USER_GAPS.md           # 用户视角缺口（v0.4.1 全部划掉）
│   └── NOVEL_STUDIO_ARCHITECTURE.md  # 角色 × 工厂矩阵 + artifact 定义
│
├── .github/workflows/ci.yml   # frontend + rust 两个 job
├── package.json               # npm run check 跑全套
├── vitest.config.ts           # 前端测试（98 spec）
└── .npmrc                     # only-built-dependencies（esbuild + vue-demi）
```

---

## 3. 关键领域概念

### 角色（Roles）

前后端一致的字符串 id，参见 `stores/factoryConfig.ts` 里的 `FactoryRoleKey`：

| id | 中文 | 干什么 |
|----|------|------|
| `analyst` | 题材分析师 | 起手评估市场 |
| `worldbuilder` | 设定师 | v0.4.1+ 从种子扩世界圣经 |
| `Architect` | 编剧 | 短篇：flat 大纲；长篇：卷纲 |
| `Critic` | 审稿 | 剧本工厂对抗 |
| `Auditor_Prime` | 监制 | 剧本终审 + 长篇档案师 |
| `Master_Director` | 总导演 | 演绎工厂调度 |
| `Actor_A/B` | 演员 | 演绎工厂对白 |
| `Chronicler` | 史官 | 逐章正文；长篇里也承担"卷章展开" |
| `refiner` | 精修师 | 去 AI 味 |
| `planner` | 细纲师 | 出版工厂章纲 |
| `continuity` | 连续性序监 | 章间校对 |

`getAgentDisplayName()` 在 `utils/productionFormatters.ts` 里做 id → 中文映射。

### 数据流（共享工作区）

**路径解析** 在 `state.rs::shared_workspace_root()`：
1. `OMNI_SHARED_WORKSPACE` 环境变量（测试用）
2. 旧路径 `D:\Omni-Factory\shared_workspace`（**仅存在时用**，保留老数据）
3. `%APPDATA%\omni-factory\shared_workspace`（新装默认）

**关键文件**：
- `auto_novel_state.json` — 自动模式核心状态（v0.4.0+）
- `world_state.json` — 长篇档案师维护（v0.5.0+）
- `studio_bible.json` — 设定圣经（六段结构）
- `studio_project_profile.json` — 项目画像
- `script_factory_state.json` — 剧本工厂
- `production_factory_state.json` — 演绎工厂
- `publishing_state.json` — 出版工厂（自动模式镜像也写这里）
- `refinery_state.json` — 精修工厂
- `outline_for_production.json` — 出版工厂的大纲快照

**写盘一律走 `atomic_write`**（tmp + rename），从不直接 `tokio::fs::write`。

### 自动模式管线（v0.5.0）

```
一句话种子
  ↓
[phase: building-world]  worldbuilder 扩 6 段圣经 → studio_bible.json
  ↓
[phase: planning-outline]
  短篇（≤30 章）：Architect 一次 flat outline
  长篇（>30 章）：Architect 只出卷纲（5-15 卷）
  ↓
[phase: writing-chapters + expanding-volume 交替]
  循环：
    - 长篇：如果当前卷章纲没展开 → 先展开
    - Chronicler 写这一章（prompt 只带：当前卷 + 世界状态 + 最近 3 章摘要 + 本章细纲）
    - 长篇：Archivist 更新 world_state.json
  ↓
[phase: completed] mirror 到 publishing_state.json 让阅读器/精修工厂能读
```

**长篇阈值** 在 `useAutoNovel.ts::LONG_FORM_THRESHOLD = 30`。

---

## 4. 每次动手前必看

### 快速起手 3 命令

```powershell
# 装依赖（pnpm 11，见 ENGINEERING.md）
pnpm install --no-frozen-lockfile

# 全套本地校验（tsc + tauri check + vitest + rust test）
npm run check

# 起 dev（web 端；桌面壳走 tauri dev）
npm run dev
```

启动 dev 端口 1420；HMR 生效。改 Rust 需要重启。

### 发 release

```powershell
# 1. 版本号三处同步：package.json / src-tauri/Cargo.toml / src-tauri/tauri.conf.json
# 2. README.md 顶部"当前版本"和"构建产物"行同步
# 3. 前端 + Rust release build：
"node_modules/.bin/vite.cmd" build
cd src-tauri && cargo build --release
# 4. exe 在 src-tauri/target/release/omni-factory.exe（~16 MB）
# 5. git commit + git tag -a v0.x.y -m "..."
```

Tauri 打包 msi/nsis 走 `npm run tauri-build`，很慢，只在正式发行时跑。

### CI

`.github/workflows/ci.yml` 两个 Windows job：
- frontend：`pnpm install` + `vue-tsc --noEmit` + `vitest run`
- rust：`cargo check --locked` + `cargo test --lib`

Windows-only 是有意的（Tauri exe 目标平台）。

---

## 5. 硬规矩（违反就是要 revert）

### 5.1 IPC 调用 **必须** 走 `@/api/ipc`

不要直接 `import { invoke } from '@tauri-apps/api/core'`。当前只有 3 个文件例外：
- `src/api/ipc.ts`（wrapper 自身）
- `src/stores/project.ts`（历史遗留 `invokeTool` 死代码指向的 gateway 命令，见文件内注释）

新写 Tauri 命令，同步：
1. Rust 端 `#[tauri::command] pub` 函数（在 `llm/state/search/keys` 之一）
2. `lib.rs::run()` 的 `invoke_handler!` 里加对应 `模块::命令`
3. `src/api/ipc.ts` 加类型化 wrapper
4. 调用方从 `@/api/ipc` import

### 5.2 状态文件写盘走 `atomic_write`

任何新加的 `save_*_state` 命令，写盘用 `crate::state::atomic_write`。
读盘用 `tokio::fs::read_to_string`（读不用原子）。

### 5.3 主题/样式

- 颜色**全部**走 CSS 变量：`var(--paper)` `var(--ink)` `var(--accent)` 等
- **不要**硬编码 `#fff`、`#3b82f6` 之类的 hex —— 会在暗/亮主题之间跳
- 字体走 `var(--font-serif)` / `var(--font-sans)` / `var(--font-mono)`
- 圆角走 `var(--radius)` 或 `var(--radius-lg)`（2px / 4px）
- 新组件如果是 modal，`@import '@/components/modal.css'` 用 `.omni-modal-*` 骨架
- 新文件**不加 emoji**（AI 味来源之一）

主题定义在 `src/App.vue` 的 `<style>` 块，两套 tokens：`:root[data-theme='light']` 和 `[data-theme='dark']`。

### 5.4 日志

- Rust：用 `tracing::info!(target = "omni::xxx", key = value, "message")`，不用 `eprintln!`
- 前端：composables 内部用 `console.log/warn/error`；对用户可见的日志走 store 或组件 ref

`RUST_LOG=omni::stream=debug` 可以看具体某个模块。

### 5.5 测试

新加纯函数 utils **必须** 带 vitest。放同名 `.spec.ts` 在旁边。命名对齐现有的：
- `productionParsers.spec.ts`
- `sceneAuditParser.spec.ts`
- `productionSnapshot.spec.ts`

复杂业务逻辑（有 Tauri IPC）不用测 —— 依赖太深，测了也是骗自己。

Rust 端新加 pure 函数（不依赖 tokio runtime 或 Tauri state）就 `#[cfg(test)] mod tests` 放同文件底部，参考 `state.rs::tests` 的 `atomic_write` 4 个测试。

### 5.6 版本控制

- 用户明确要 commit 才 commit
- **绝不**在无 commit 意图时 `git commit`
- commit 消息用 conventional 前缀：`feat(area)` / `refactor(area)` / `fix(area)` / `chore` / `test` / `ci` / `docs`
- Body 说清楚**为什么**改（不是流水账），最后一行加 `Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>`
- 每次 release 打 annotated tag：`git tag -a v0.x.y -m "..."`
- **绝不** `git push` 除非用户明说

---

## 6. 已经解决的东西（别再动）

见 `docs/USER_GAPS.md` —— 12 个 gap 全部划掉了。特别注意：

- **强制通过** 不是 pass，是 `chapter.forcedApproval` 打标 → 健康度 danger 提示复核
- **章节 diff** 走 `snapshotBefore(chapter, reason)` → `previousContent` → `ChapterDiffModal`
- **审阅队列** 在 `utils/projectHealth.ts::buildReviewQueue`，Dashboard 校勘按钮显示 badge
- **按章成本** 在 `stores/project.ts::chapterCostMap`
- **单章硬预算 abort** 在 `stores/project.ts::chapterBudgetState()` → ChapterRenderer 的 auditLoop 顶部 check
- **API key** 优先 OS Credential Manager（`keys.rs` 三段解析）
  - 当前用户实际存的 key：`omni-factory` service 下 `minimax_api_key`（125 字符 Token Plan）
    与 `deepseek_api_key`（35 字符）。**不要**主动清除。
- **Bible 自动生成**（一键模式核心承诺，v0.4.1+）
- **余额不足自动暂停**（v0.5.1+）：`useAutoNovel.ts::classifyErrorKind()` 识别 402 /
  `insufficient_balance` / `quota_exceeded` / `账户余额` 等 → phase 切到
  `'insufficient-balance'` → UI 黄色卡片 + "充完了，继续写"按钮。**不重试**（省钱）、
  **不 mark chapter error**（干净续跑）、跨重启 canResume 正常。
- **MiniMax 路由到 Token Plan（国际）**（v0.5.1+）：`MINIMAX_BASE_URL` = `https://api.minimaxi.com/v1`
  （不是 domestic minimax.chat）。前端 `PROVIDER_PRESETS.minimax` 同步。domestic 若之后要接
  回来走 `custom` provider 手填 URL，或者拆两个 const。
- **章数上限 1000**（v0.5.1+）：`AutoNovel.vue` 起手表单 max 从 200 抬到 1000（`formValid` 也是）。
  用户的目标使用场景是 800 章 × 2500 字 = 200 万字。

**不要重新实现**这些，看现有代码找入口修改即可。

---

## 7. 已知边界（要动前先想清楚）

### 7.1 ChapterRenderer.vue（~5900 行）

出版工厂视图，还是最大的单文件。已经抽出去的：
- WritingSettingsModal / EditChapterModal / InterventionModal / ForeshadowingPanel
- ChapterDiffModal（版本对比）

剩下的大块难拆，都是深度耦合到 20+ refs：
- 全文细纲面板（planAnalysisResult / skeletonResults / expandProgress / lastDebugOutput / agentOutputs 等）
- Agent 输出日志面板
- 章节列表本体（chapters + selectedChapter + pendingIntervention + openActionMenu + 多个按钮回调）

拆需要**先重构状态**（拉到 store 或 sub-composable）再抽 UI。急着拆先容易 break。

### 7.2 useProduction.ts（~1850 行）

演绎工厂 orchestrator。已经抽出去：
- 状态序列化 → `utils/productionSnapshot.ts`
- 纯格式化 → `utils/productionFormatters.ts`
- 审核解析 → `utils/sceneAuditParser.ts`

剩下 `startProduction`（400 行 main loop）和 `directorParseScenes`（240 行）是有状态的核心 loop，需要设计 SceneRunner 类才能拆。

### 7.3 自动模式还没做

- Playwright / Tauri e2e 冒烟测试
- 卷纲预览 gate（可选：出卷纲后停下让用户改）
- 精修工厂对 400 章的虚拟滚动（章节列表现在直接 v-for，多了会卡）
- 档案师自身的 retry（现在失败会静默降级）
- 卷纲编剧输出不完整时的 fallback / JSON 修复

### 7.4 已发现待修 bug（v0.5.1 开发中）

**优先级 P0 — 让长篇能真跑起来**：

1. **`start()` 从不设 `mode: 'long'`**（`useAutoNovel.ts:989-1003`）
   - 当前 `state.value = { ...createInitialState(), seed, ... }`，`createInitialState()` 里
     `mode: 'short'`，start() 从不基于 `seed.targetChapters > LONG_FORM_THRESHOLD` 覆盖
   - 结果：用户选 800 章，UI 说"长篇模式将自动启用"，但代码走短篇路径（一次性 flat outline、
     没档案师、没世界状态摘要、没卷纲两级）
   - **修法**：`start()` 里加 `mode: seed.targetChapters > LONG_FORM_THRESHOLD ? 'long' : 'short'`

2. **短篇编剧静默截断章数**
   - 场景：用户选 800 章走短篇路径，架构师被告知 target 800 但只吐 9 卷 × ~4 章 = 36 章
   - 结果：`totalChapters = flattenChapters(outline).length = 36`，前端啥都不知道，跑 36 章就
     报完成
   - **修法**：`callArchitect` 后加校验 —— `outline chapters < seed.targetChapters * 0.8`
     直接 throw，让 phase 转 error 给用户重试而不是静默按 36 章跑完

3. **世界构建师 JSON 解析失败率高**
   - `useAutoNovel.ts::buildBibleFromSeed` 有时报 "输出无法解析为 JSON（降级：不注入 bible 继续跑）"
   - 触发点应该是 MiniMax 又漏思考内容或者用 markdown 代码块包裹了 JSON
   - **修法**：先看 `prompts/agents/worldbuilder.ts` 的 system prompt 有没有明确说 "no markdown block"，
     然后 parser 用 `extractJsonFromText` 之类的宽容抽取（`sceneAuditParser.ts` 里有现成的）而不是
     直接 `JSON.parse`

**这三个连在一起会翻车**：mode 错 → 短篇 architect 硬处理 800 → 截 36 → bible 又失败 → chronicler
啥连贯性保障都没有 → 用户烧了钱得到一本会漂的 36 章小说。**下一次会话第一件事就是修 P0 这三个。**

---

## 8. 决策记录（为什么这样设计）

### 为什么自动模式跳过演绎工厂

演绎工厂让 AI 角色互相说话推剧情，质量上比史官"叙述"高 15-20%，但**慢 3-5 倍、贵 3-5 倍**。一键模式的用户契约是"扔一句话回来看小说"，慢不起。想要高质量走精控。

### 为什么长篇要两级大纲

一次让编剧输出 400 章大纲：
- DeepSeek/MiniMax context 塞不下，第 50 章就 truncate
- 每次写章都塞整本大纲：token 全烧掉
- 编剧根本没能力一次规划 400 章的因果链，输出会烂

两级：先出 10 卷梗概（编剧擅长的粒度），写到哪卷才 lazy 展开那卷。

### 为什么档案师用 Auditor_Prime 这个 role

不是因为它是审核 —— 而是想把这个"读章 → 输出结构化状态"的活儿路由到成本较低但推理稳定的模型。可以在 `/config` 页面改 Auditor_Prime 的 provider（现在默认走 DeepSeek Flash）。

### 为什么两套 pnpm-lock.yaml 和 package-lock.json 都留着

用户本机 npm 环境坏了，我们改成 pnpm 装 vitest。但项目原本有 package-lock.json。留着两个让任一 flow 都能装。见 `ENGINEERING.md` 的 "Continuous Integration" 段。

### 为什么修 hardcoded #fff 到 var(--paper)

v0.3.0 之前用户全屏亮蓝色（AI 味标志之一）。改成 paper/ink 后，Toggle 圆圈、按钮文字里的 `#fff` 就在朱砂上飘着一个白点，很突兀。已经系统性清了一轮，新代码继续遵守。

---

## 9. 快速答疑（新会话第一次读这个）

- **写代码前测试要跑吗**：改了 utils 或 store 跑 `npm run test`；改了 Rust 跑 `npm run test:rust`；大改跑 `npm run check`
- **改 prompt 要不要测**：不要，prompts 是纯字符串函数，测了没意义
- **能不能加新的 Tauri 命令**：能，但走 5.1 的四步
- **能不能新起一个 view**：能，`src/views/` 加文件 + `router/index.ts` 加路由 + `App.vue::mainRoutes` 加导航
- **精修工厂能不能改**：能，但 `RefineryControl.vue` 是 1000+ 行，diff 逻辑复用 `utils/diff.ts` 别重写
- **加了组件要不要单独测**：Vue 组件视觉行为不测；里面如果有可提取纯函数就抽到 utils 测
- **git 相关**：**不要**在用户没明说时 push / force-push / delete branch / rebase main

---

## 10. 版本历史

- `v0.1.0-backup-before-plan-c` — 用户之前留的 tag
- `v0.2.0-plan-c-final` — 用户之前留的 tag
- **v0.3.0** — bible 编辑器 · 版本对比 · 章节重写菜单 · Rust 模块化 · 双主题
- **v0.5.1-wip** — 正在开发（本次会话）
  - MiniMax 路由改到 Token Plan（`api.minimaxi.com/v1`）· 提交 `17e8f98`
  - `PROVIDER_PRESETS` 刷新（qwen3-max / glm-4.5 / DeepSeek-R1 / OpenRouter 等）
  - 章数上限 200 → 1000（`AutoNovel.vue`）
  - 新增 `AutoPhase = 'insufficient-balance'` · `classifyErrorKind` helper · 专用暂停 UI
  - **未提交**：`src/composables/useAutoNovel.ts` + `src/views/AutoNovel.vue`（余额检测 + 章数上限）
  - **P0 剩余**：`mode` bug、静默章数截断、worldbuilder JSON 解析（见 §7.4）
- **v0.4.0** — 自动模式落地 · Dashboard 大改 · FactoryConfig 6 处修复
- **v0.4.1** — bible 从 seed 自动生成 · chronicler 重试 · 实时 ETA
- **v0.5.0** — 长篇管线（两级大纲 · lazy 展开 · 档案师 · 世界状态摘要）

发布检查见 §4 的 "发 release"。
