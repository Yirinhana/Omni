# NovGen 主理人：对话式 Agent 模式设计（含 Omni → NovGen 改名）

日期：2026-07-10
状态：已与用户逐段确认通过（商业化部分明确移出本期范围）；
2026-07-10 追加：用户拍板产品改名 NovGen，随本期一并落地

## 0. 一句话

把 Omni 的主入口从"表单 + 按钮"改成"和 agent 对话"：agent 引导用户把管线需要的内容
聊出来，自动管线默认跑起来，跑批中用户随时用自然语言插手，按卷推进、卷间停靠汇报。
管线仍是引擎，agent 是对话入口 + 转向盘。

参照物：用户提供的 OpenWrite v1.2.6（闭源商业 Flutter 应用，已实跑观察）——
三栏 AI-IDE 布局、对话引导建书、agent 每轮给可点击的下一步选项。
抄它的交互形态，不抄引擎（Omni 已有实证跑过 155 万字的管线）。

## 1. 范围

### 做

- 新视图 `AgentStudio.vue`（路由 `/agent`），三栏 AI-IDE 布局，成为 Dashboard 主引流
- 新 composable `useAgentChat.ts`：对话状态 + agent tool-loop
- 新 FactoryRoleKey 角色 `concierge`（主理人），走现有 factoryConfig 路由，默认 DeepSeek
- JSON action 工具协议（纯函数解析器 `utils/agentActions.ts`，vitest）
- 消息内嵌交互卡片 + quick action 按钮
- 管线新增 `awaiting-volume-review` 卷间停靠 gate（可开关）
- 对话历史持久化 `agent_chat_state.json`
- 管线错误主动播报进对话流
- 导航调整：阅读器/精修保留，/auto 表单、创作中台、剧本/演绎/出版工厂退出导航（代码与路由保留）

### 不做（本期明确排除）

- 商业化（套餐/中转网关/账号计费）——用户拍板"之后再说"。架构上已留口子：
  将来"Omni 套餐"= factoryConfig 多一个 provider preset 指向中转网关
- "薅大厂免费羊毛"转卖——已评估不可行（违反各家免费额度 ToS，封 key 风险）
- Gemini 官方对话框中转——不可行（无工具执行环境）；但 Gemini API 支持 function
  calling，将来可作为 concierge 的 custom provider，零架构改动
- Rust 端改动（原生 function calling 等）——JSON 文本协议不需要
- 逐章确认模式——用户选定"按卷推进，卷间停靠"

## 2. 总体架构

```
┌─ AgentStudio.vue（新视图，/agent）
│   三栏：书架栏 | 对话流 | 作品资产栏
│
├─ useAgentChat.ts（agent 大脑，新 composable）
│   对话历史 + tool-loop：
│   concierge LLM 输出 JSON → parseAgentAction → 执行 → 结果回填 → 继续
│
├─ concierge 角色（新 FactoryRoleKey）
│   走 invokeAgentStream + factoryConfig 路由，默认 DeepSeek（便宜、JSON 稳）
│
└─ useAutoNovel（架构不动，加一个 gate）
    模块级单例状态 → agent 与现有进度 UI 天然共享，零桥接
    agent 通过已有 API 驱动：start / pause / resume / cancel /
    addViewpoint / removeViewpoint / saveCanonEdits / approveCanon / state
```

零新依赖。不动 Rust。

## 3. UI：三栏 AI-IDE 布局

```
┌──────────┬────────────────────────┬──────────────┐
│ 书架栏     │  对话流（主区）           │ 作品资产栏      │
│ 每本书     │  agent 消息 + 用户消息    │ 圣经 / CANON  │
│ 一个会话   │  消息内嵌交互卡片：        │ 卷纲（逐卷）    │
│           │  · seed 确认卡           │ 章节列表       │
│ (对齐现有  │  · canon 评审卡          │ 世界状态       │
│  多书藏本) │  · 卷间汇报卡             │ 点击→中区预览/  │
│           │  · 进度条卡（跑批时常驻）   │ 行内编辑       │
└──────────┴────────────────────────┴──────────────┘
```

- 右栏是把现有分散资产（studio_bible / canon / 卷纲 / 章节 / world_state）挂成一棵树，
  点击在对话区预览。读同一批状态文件，不新增数据源
- 书架栏对齐现有多书藏本（archived books + 当前书）
- 样式遵守硬规矩：CSS 变量、无 emoji、modal 用 `.omni-modal-*` 骨架

## 4. 对话引导（前期，替代表单）

- concierge system prompt 携带"管线需求清单"：题材、主角、市场风格三档、目标章数、
  硬性标签（如"无cp"）、可选文风样本
- 逐项引导：用户可一句话全给，也可让 agent 一项项问、给建议
- 聊够后 agent 出 **seed 确认卡**（组装好的 AutoNovelSeed + quick actions：
  [确认发车] [还要改]）；确认后调 `start()`
- "聊够"由双层判定：agent 自认为可发车时调 set_seed，前端用纯函数校验必填字段
  （题材/章数/风格档）齐全才亮确认卡，缺项时把缺什么回填给 agent 继续问
- canon 评审闸门（`awaiting-canon-review`）接进对话：agent 把 canon 摘要成消息，
  用户聊天里提修改 → `saveCanonEdits` → `approveCanon` 放行

## 5. 跑批中：对话即转向盘

管线默认自动跑。用户消息由 agent 分类执行：

| 用户说 | agent 动作 | 打断管线？ |
|---|---|---|
| "写到哪了/花了多少钱" | 读 state 回答 | 否 |
| "下一章让她遇到刺客" | addViewpoint(chapter) | 否 |
| "这一卷整体压抑一点" | addViewpoint(volume) | 否 |
| "全书记住：她不谈恋爱" | addViewpoint(global) | 否 |
| "暂停/继续" | pause / resume | 是/恢复 |
| "算了不写了" | cancel，**必须二次确认** | 是 |
| "第三卷大纲整个改" | pause → 改卷纲 → resume | 是 |

### 卷间停靠（新 gate）

- 仿 `awaiting-canon-review` 模式，新增 phase `awaiting-volume-review`
- 每卷写完管线停靠，agent 主动发**卷间汇报卡**：本卷剧情要点、世界状态关键变化、
  下卷卷纲预告 + quick actions：[继续下一卷] [调整下卷大纲] [这卷有问题，展开说]
- **可开关**（挂机连跑多卷时关闭）；关闭时卷完成仍发汇报消息，只是不停
- gate 是合法停靠态：canResume 覆盖、跨重启恢复（对齐 awaiting-canon-review 现有处理）

## 6. 工具协议（JSON action）

concierge 每轮输出：

```json
{
  "reply": "给用户看的话（必填）",
  "action": { "name": "inject_viewpoint", "args": { "text": "...", "scope": "chapter" } },
  "options": [ { "label": "继续下一卷", "send": "继续" } ]
}
```

- `action` 可空（纯聊天）；`options` 可空（无快捷选项）
- 解析用现成 `extractJsonFromText` 宽容抽取；解析失败按纯文本 reply 处理（降级不炸）
- 点击 option 按钮 = 替用户发送 `send` 文本。打字与点按钮永远等价，按钮只是快捷方式
- 工具执行结果（成功/失败/状态摘要）作为 system 观察回填对话，agent 可追一轮总结

工具表（首批）：

| name | 映射 |
|---|---|
| report_status | 读 useAutoNovel.state（phase/章数/成本/ETA） |
| set_seed / start_pipeline | 组装 seed → start() |
| pause / resume / cancel_pipeline | 同名 API（cancel 需 UI 层二次确认） |
| inject_viewpoint / remove_viewpoint | addViewpoint / removeViewpoint |
| update_canon / approve_canon | saveCanonEdits / approveCanon |
| approve_volume | 卷间 gate 放行（新增） |
| update_volume_outline | 暂停态下改指定卷卷纲（新增，写回 state） |

解析器 + 参数校验 = 纯函数 `utils/agentActions.ts`，vitest 覆盖。

## 7. 持久化与错误处理

- 对话历史 `agent_chat_state.json`：writeSharedFile，每条消息落盘，重启恢复
  （对齐"软件信息必须持久化"反馈）
- concierge LLM 报错：错误进对话流 + 重试按钮；余额类沿用 classifyErrorKind
  （insufficient-balance 黄卡逻辑不变，agent 也播报）
- 管线错误主动播报进对话流（现在只躺日志区）；phase 变化由 watcher 驱动 agent 开口
  （completed / awaiting-volume-review / insufficient-balance / error）
- 对话历史过长：只送最近 N 轮 + 固定的状态摘要块进 prompt（管线状态本身就是最好的
  "记忆"，不依赖对话全文）

## 8. 测试

- `utils/agentActions.ts`（JSON 解析、action 校验、未知 action 拒绝）→ vitest
- seed 完备性判断（聊到什么程度可发车）纯函数 → vitest
- 卷间 gate 状态机（进入/放行/开关/跨重启）：逻辑尽量下沉纯函数 + vitest；
  全链路走 CDP 黑盒驱动真实 exe 验证（老规矩，无源码断言不算数）
- prompt 改动涉及 chronicler/archivist 时跑连贯性 sanity check

## 9. 决策记录

- **为什么 agent 放前端 TS 而不是 Rust**：管线本体（useAutoNovel）在前端 JS，
  模块级单例，agent 同运行时直接共享响应式状态；Rust 端要反向驱动前端，架构倒置
- **为什么 JSON 文本协议而不是原生 function calling**：不动 Rust；全 app 结构化输出
  都走 extractJsonFromText 且已实证；工具面小（~10 个）；将来要升原生协议只改
  useAgentChat 一处
- **为什么按卷停靠而不是逐章**：用户拍板；800 章逐章确认等于告别自动；卷间 gate
  与 lazy 卷展开天然对齐
- **为什么保留旧视图代码只撤导航**：改动面最小，回退零成本；精修/阅读器是消费端必留

## 10. 改名 Omni → NovGen（2026-07-10 追加）

**原则：品牌层全改，数据层标识不动。**

### 改（用户可见）

- `tauri.conf.json` productName / 窗口标题 → NovGen（exe 随之变 `novgen.exe`，
  kill/rebuild/relaunch 工作流与 CLAUDE.md 同步更新）
- `package.json` name、README、Dashboard/App.vue 等 UI 文案中的 "Omni-Factory"/"Omni"
- 新 agent 的自称（"NovGen 主理人"）

### 不动（硬红线，动了丢数据）

- keyring service 名 `omni-factory`（凭据管理器里的 MiniMax/DeepSeek key 挂在它下面）
- 共享工作区路径 `%APPDATA%\omni-factory\shared_workspace`（155 万字的书在里面）
- 环境变量 `OMNI_SHARED_WORKSPACE`、Rust tracing target `omni::`
- 状态文件名（auto_novel_state.json 等）
- 仓库目录名 E:\Omni-Factory-UI（用户自己决定要不要另行迁移）
