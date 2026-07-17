# NovGen Slice 0.5 调用、并发与质量风险验证实施计划

> 状态：执行中
> 对应规格：`docs/superpowers/specs/2026-07-15-novgen-qianqiu-subagent-writing-system-design.md` v0.2
> 范围：隔离验证，不接管现有正式书籍，不迁移用户数据

## 目标

在扩大 NovGen 架构改造前，用 3 至 5 章真实侍从链路证明四件事：

1. 模型结构化输出能够被校验、修复、重试和明确熔断，程序不会臆造语义。
2. 每个任务的流、取消和迟到结果彼此隔离。
3. 每本书的正式提交串行、版本化，正文与台账不会半提交。
4. 在每章完整覆盖必要质量职责的前提下，得到可复现的延迟、token、费用和人工阅读样本。

## 基线事实

- 当前 `useAgentStream()` 每个实例已有独立 `streamId`，但 `useAutoNovel.ts` 主链仍使用模块级 `streamClient`。
- 抽卡流程已经通过“每个候选一个 `useAgentStream()`”证明实例隔离路径可用。
- 当前宽容 JSON 解析分散在 `agentActions.ts`、`sceneAuditParser.ts` 和 `useAutoNovel.ts`，没有统一的类型化侍从结果适配层。
- `useAgentChat.ts` 的 `SerialTaskQueue` 只串行化聊天持久化；自动写作资产没有统一的单书提交所有权。
- Rust `atomic_write` 能保证单文件替换，但不能单独证明多文件正文/台账是一笔逻辑事务。
- v0.7.0 基线已有 301 项前端测试、20 项 Rust 测试和可运行的 Windows release 构建记录。

## 硬约束

- 砚秋仍是唯一面向用户的主 Agent。
- 保留 `import_style` / `import_skill` 任意本地绝对路径读取能力。
- 不读取、修改或清除 API key。
- 不接管、覆盖或迁移现有用户书籍。
- 所有实验资产使用独立命名空间，不冒充正式章节。
- 每章必须覆盖人物、连续性、信息边界、伏笔、文风、主线和终局职责。
- 成本只记录，不作为跳过职责或降低质量的依据。
- DeepSeek 正式岗位维持 V4 Flash；Pro 仅可生成一次匿名对照，不自动改变配置。
- 不新增 npm 包或 Rust crate。
- 本地 commit 可在门禁通过后进行；远程 push 需用户单独确认。

## 文件结构

### 第一批：可靠结构化结果

- Create `src/utils/structuredResultAdapter.ts`
- Create `src/utils/structuredResultAdapter.spec.ts`
- Modify `src/utils/agentActions.ts`，仅复用确定性 JSON 字符串修复函数时进行无行为变化重构

### 第二批：任务运行时

- Create `src/runtime/subagents/types.ts`
- Create `src/runtime/subagents/taskRuntime.ts`
- Create `src/runtime/subagents/taskRuntime.spec.ts`
- 每个 task attempt 创建独立流客户端与取消句柄
- 使用 `runId + taskId + taskVersion + attemptId` 拒绝迟到结果

### 第三批：单书提交

- Create `src/runtime/books/bookCommitQueue.ts`
- Create `src/runtime/books/bookCommitQueue.spec.ts`
- Create `src/runtime/books/commitJournal.ts`
- 候选资产写入实验命名空间；通过版本、锁与 run 校验后才提交

### 第四批：隔离验证器

- Create `src/runtime/spike/` 下的章节 DAG、指标与报告模块
- 实验入口默认不可见，不改变 `/agent` 主界面工作流
- 报告写入独立的 `novgen_spike/` 工作区子目录

## Task 1：统一结构化结果适配层

- [x] 支持纯 JSON、Markdown 代码围栏和前后说明文字。
- [x] 支持对象与数组根节点。
- [x] 只修复字符串中的裸换行、回车和制表符等确定性语法问题。
- [x] 通过调用方提供的类型校验器验证语义必填项。
- [x] 缺少语义字段时返回 `semantic` 失败，不生成默认事实。
- [x] `finish_reason=length` 或 partial 响应返回 `incomplete` 失败。
- [x] 返回修复次数、重试次数、fallback、finish reason 和脱敏原文引用。
- [x] Vitest 覆盖成功、语法修复、语义缺失、截断和数组根节点。

门禁：新增测试通过，完整前端测试与类型检查通过。

## Task 2：任务级流与执行账本

- [x] 定义 `AgentTask`、`AgentAttempt`、`AgentResult` 和状态迁移。
- [x] 流客户端通过工厂创建，禁止运行时持有共享模块级客户端。
- [x] 单任务语义修复最多一次，随后按岗位策略重试或切换模型。
- [x] 取消 A 的测试必须证明 B 仍可完成。
- [x] 旧 run、旧 taskVersion 和旧 attempt 的结果不得进入 accepted 状态。
- [ ] 记录排队、首 token、执行、解析、修复和总耗时。

门禁：并发、取消、超时、重试、fallback 和迟到结果测试全部通过。

## Task 3：单书提交队列

- [x] 同一本书严格按入队顺序提交，不同书互不阻塞。
- [x] 读取时记录 `baseVersion` 与锁快照。
- [x] 提交时检查当前 run、版本、锁和待处理用户指令。
- [x] 多资产先写候选，再把提交日志与正式引用作为单个状态原子切换。
- [x] 中断后能判定未提交、已提交或待恢复，不能重复落章。
- [x] 版本冲突返回显式错误并要求重新装配任务。

门禁：故障注入测试证明不会出现正文更新而台账停留旧版本的可见状态。

## Task 4：3 至 5 章真实风险验证

> 2026-07-17 前置补强：首次真实运行暴露事实接地假阳性（编辑稿凭空新增事实、凭证官误批），
> 已按 `docs/superpowers/specs/2026-07-16-spike-claim-ledger-design.md` 与
> `docs/superpowers/plans/2026-07-16-spike-claim-ledger.md` 落地 claim-source ledger 硬门禁；
> 本任务的真实重跑必须在该门禁生效后进行，第一章需先通过人工阅读。

样本覆盖：

1. 普通推进章。
2. 多人对话章。
3. 悬疑与角色知识隔离章。
4. 关键行动章。
5. 长上下文连续章。

每章 DAG：

```text
ChapterBrief
  -> 写前全局预检
  -> 相关角色并行推演
  -> 初稿
  -> 机械检查
  -> 语言节奏修订
  -> 连续性审查 || 全局监制
  -> 汇合与定向返修
  -> 实验提交
```

记录指标：

- 结构化首轮成功率、语法修复率、语义重试率和最终失败率。
- 各阶段耗时、整章关键路径和返修轮次。
- 输入/输出 token、费用与模型降级。
- 取消串扰、过期回写和提交冲突。
- 每章质量问题、修复证据和最终人工阅读样本。

## Task 5：风险复盘与后续裁决

- [ ] 生成不含密钥和完整敏感 prompt 的风险报告。
- [ ] 对照规格 18.2 的最低条件逐项判定。
- [ ] 只优化 DAG、上下文和重试参数，不取消必要质量职责。
- [ ] 更新规格中的实测结论和 Slice 1 参数。
- [ ] 通过后才把可靠调用、Runtime 与提交协议接入正式流水线。

## 每批验证命令

```powershell
& "node_modules/.bin/vitest.cmd" run
& "node_modules/.bin/vue-tsc.cmd" --noEmit
& "node_modules/.bin/vite.cmd" build
cargo test --lib --manifest-path src-tauri/Cargo.toml
```

需要真实桌面验证的批次再执行 release 构建、启动 EXE 和 CDP 黑盒；纯函数第一批不提前杀掉正在运行的应用。

## 验证记录

### 2026-07-15 基础层批次

- 新增聚焦测试：结构化适配、任务运行时、提交队列和 Spike 存储均通过。
- 全量 Vitest：通过。
- `vue-tsc --noEmit`：通过。
- Vite production build：通过。
- Rust lib tests：20/20 通过。
- 未接入正式书籍，未修改用户数据，未启动真实模型验证。
