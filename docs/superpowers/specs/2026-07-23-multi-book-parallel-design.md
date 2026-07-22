# 多书并行管线设计稿

> 2026-07-23。上游规划书：`2026-07-22-ming-an-lines-and-workbench-plan.md` §三。
> 目标：管线从"全局单例"改为"每书一个实例"，多本书各自并行（各跑各的相位），
> UI 有任务面板可切换查看；砚秋的所有管线工具带目标书维度。

## 1. 现状（为什么天然单线程）

- `useAutoNovel` 是**模块级单例 composable**：`state`（seed/phase/volumes/chapters/canon/…）、
  `running`、`runSeq`、`streamClient`、`cancelRequested` 全部全局一份。
- 状态落盘是**单文件**：`auto_novel_state.json`、`story_canon.json`、`story_actions.json`、
  `studio_bible.json`、`publishing_state.json`、`world_state.json`——第二本书起手就清空第一本
  （`clearedForNewSeed` 注释明写"避免跨书污染"）。
- 相位 watcher、里程碑播报、砚秋工具（advance/cancel/inject_viewpoint/update_canon/…）
  全部读这个唯一 state。
- 优点要保留：世代号防僵尸（runSeq）、原子写盘、单例 stream 客户端背压。

## 2. 目标形态（Codex 任务面板式）

- 每本书一个 **PipelineInstance**：独立 state、相位机、canon/卷纲/章、取消标记。
- 一个 **PipelineRegistry**：`bookId → instance`，负责创建/销毁/落盘路由。
- UI 任务面板：列出所有活实例（书名/相位/进度/耗时），点击切换"当前聚焦书"——
  右侧资产栏、章节阅读、砚秋上下文都跟随聚焦书。
- 砚秋工具全面加目标书：`start_pipeline`（开新实例）、`advance_pipeline{bookId?}`、
  `cancel_pipeline{bookId?}`、`pause/resume{bookId?}`、inject_viewpoint/update_canon/
  update_volume_outline/rewrite_chapter 均带 `bookId?`（缺省 = 当前聚焦书）。

## 3. 关键设计决策

### 3.1 状态隔离：实例内聚 + 按书分文件
- `AutoNovelState` 变成实例字段（不再模块级 ref）。`useAutoNovel()` 改为
  `getPipeline(bookId)`：首次调用创建实例并 hydrate。
- 落盘从单文件改**按书分文件**：`books/<bookId>/auto_novel_state.json`、
  `books/<bookId>/story_canon.json`、…。兼容：启动时若发现旧单文件且有活书，迁移为
  `books/<currentBookId>/` 后删除旧文件（一次性迁移，写在 registry init 里）。
- `publishing_state.json`（藏本"当前书"镜像）改为 `books/<bookId>/publishing_state.json`，
  藏本阅读器按书读；书架索引 `library_index.json` 保持全局单文件（它就是目录）。

### 3.2 并发边界：哪些能真并行，哪些必须排队
- **规划/正文 LLM 调用可并行**：各实例独立 stream 客户端（每实例一个 useAgentStream），
  但要加**全局并发闸**（建议同时写作的实例 ≤ 2，规划中的不限但共用令牌桶）——
  防 DeepSeek/MiniMax 触发限流，也防 token 账单爆炸。闸放在 registry，实例请求 LLM 前取令牌。
- **写盘串行化**：共享工作区写本来就有 atomic_write，按书分文件后天然无冲突；
  `foreshadow.json`、`agent_chats_index.json` 这类"按书为值的字典文件"需要**读-改-写加锁**
  （内存互斥即可，单进程）。
- **砚秋（concierge）只有一张嘴**：她的对话轮次是单线的。多书并行时她的角色是
  "调度员"——系统观察（里程碑/叫停/报错）按书打标注入她的上下文
  （`【《打更人》】第 12 章已成` / `【《面馆》】卷纲出稿`），她回答公子时按书区分。

### 3.3 相位 watcher 与播报
- watcher 从"盯唯一 state"改为"registry 订阅所有实例的相位变化"，里程碑统一走
  一个出口（带书名前缀）。auto 模式卷末对账（E5）同理按实例触发。
- 当前聚焦书的切换：`focusBookId` 进 localStorage，刷新可恢复；砚秋系统摘要里的
  "当前书"改为"聚焦书 + 其余活书一行摘要"。

### 3.4 砚秋工具改造（逐一）
| 工具 | 改法 |
|---|---|
| set_seed/确认发车 | 创建新实例（registry.create），不再清旧书 |
| advance_pipeline | 带 bookId（缺省聚焦书），阻塞语义不变（等该实例下一步） |
| pause/resume/cancel_pipeline | 带 bookId；cancel 只停目标实例 |
| inject_viewpoint / update_canon / update_volume_outline | 带 bookId，写目标实例 |
| rewrite_chapter / read_chapter / draw_chapter | 带 bookId |
| kb_push / package_book / export_book | 带 bookId |
| 报备类（里程碑/完本/报错） | 全部带书名前缀 |

### 3.5 不做的事（防 scope 爆炸）
- 不做实例间剧情联动（书与书完全独立）。
- 不做分布式/多进程（单进程内多实例足够）。
- 第一阶段不改 spike 管线（它是独立沙盒）。

## 4. 分期实施

1. **期 1（地基）**：`PipelineRegistry` + `getPipeline(bookId)` + 按书分文件与旧档迁移；
   全局状态访问点全部改走 registry（useAgentChat/各视图）。**此期仍是单活实例**——
   只换结构不改行为，全套测试必须平绿。
2. **期 2（并行）**：多实例同时存活 + 全局并发闸（≤2 写作）+ 任务面板 UI（最小可用：
   书名/相位/进度/切换聚焦）+ watcher 改订阅制。
3. **期 3（砚秋调度）**：工具带 bookId、系统观察按书打标、她上下文里的多书摘要；
   真机双书并行实测（一书 auto 写、一书规划过目）。

## 5. 风险与对策

- **registry 改造面大**（useAutoNovel 2600+ 行、useAgentChat 2500+ 行全部读全局态）：
  期 1 必须机械式替换 + 全测试护航；建议先加 `getPipeline()` 薄壳（内部仍单例）再逐处迁移。
- **模型限流/账单**：并发闸 + 实例 LLM 调用计数上报（操作日志可见）。
- **旧会话/旧档兼容**：一次性迁移 + 迁移失败回退只读（不写坏旧档）。
- **测试**：registry 单测（创建/销毁/落盘路由/迁移）、并发闸单测、
  现有 632 项不得变红（期 1 的验收线）。
