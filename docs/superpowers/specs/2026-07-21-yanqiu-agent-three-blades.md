# 砚秋 agent 三刀：通用子代理派发 / 规则级权限 / Plan-Build 硬模式

> 日期：2026-07-21
> 状态：设计定稿（用户已拍板"可以就这么做"）。对标 opencode agents/permissions 文档。

## 刀一：通用子代理派发 `dispatch_subagent`

砚秋（主 agent）把一件有边界的活派给一个带独立 prompt/模型/权限的子代理，等结果回来继续。
对标 opencode 的 Task 工具，但岗位为网文而设。

**协议**：`dispatch_subagent { role, task, context? }`
- `role`（白名单，后续可扩）：
  - `polisher`（史官写作岗）：写/改写一段正文，输入细纲+文风+canon，输出正文。
  - `scout`（采风调研岗）：联网检索+细读，输出带来源的综述（read-only，禁写工具）。
  - `editor`（审读岗）：以番茄读者视角通读指定章，输出问题清单（read-only）。
  - `structor`（设定译官，已有现成 prompt 可复用）：散文设定→结构化 canon。
- `task`：一句话任务书。`context?`：可选补充材料（章号/设定片段等）。
- 执行：独立 `useAgentStream` 实例（取消互不串扰，照 spike subagents 模式），role→模型走
  factoryConfig 角色路由；read-only 岗不接写入类工具。
- 结果：子代理的产出全文 + 耗时进 observation（followUp），工具卡显示"派 {role} 办 {task前20字}"。
- 防失控：单任务 maxTokens 封顶 + 超时 5 分钟 + 嵌套禁止（子代理不再拿 dispatch_subagent）。

五处同步照旧（白名单/validateAction/executeAction/humanize/工具表）。

## 刀二：规则级权限

从"step/auto 两档"升级为规则表，回答"哪些事她可以自己干、哪些必须问公子"。

**模型**：`factory_config.json` 加 `permissionRules: Array<{ tool: string|'*', decision: 'allow'|'ask'|'deny' }>`，
按序匹配、**后写优先**（对齐 opencode 语义）。默认值：
```
*: allow                       # 读类/查类全部放行
delete_book: ask
cancel_pipeline: ask
update_canon: ask              # 改圣经必须跟公子讨论（用户原话诉求）
author_setting: ask
kb_push: 跟随 approvalMode     # step 请示 / auto 自推
set_approval_mode: ask
```
- `ask` 的工具：executeAction 不直接执行，先出确认哨兵 option（复用 __confirm__ 模式，
  用户点了 deterministic 执行，不走 LLM 二次确认）。
- `deny`：直接拒绝并说明（Plan 模式就是全 deny 的特化）。
- 规则在设色页可视化编辑（v1 只改 JSON + 工具表里提示，UI 后补）。

## 刀三：Plan/Build 硬模式

`set_approval_mode` 之外加第三态 `discuss`（只读讨论态）：砚秋所有写工具（除 read/search/
remember/ask 类）一律 deny，用于纯聊剧情/头脑风暴/审方案，不设防任何执行。
- 输入卡权限药丸三态循环：逐步审批 → 完全访问 → 只读讨论。
- discuss 态下她调写工具 → 统一提示"当前是只读讨论态，切回逐步审批或完全访问才能动手"。

## 落地顺序

1. 原生 function calling（在做）验收后接刀一（dispatch_subagent 是侍从链路的轻量前身）。
2. 刀二规则表（与刀三共用 permissionRules 机制）。
3. 刀三 discuss 态（药丸三态）。
