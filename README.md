# NovGen

NovGen 是基于 Tauri 2 + Vue 3 的 Windows 桌面小说创作 Agent。砚秋是唯一主入口：用户在对话里构思、开书、干预剧情、审阅和导出，长篇管线作为她背后的执行引擎运行。

当前版本：**0.7.0**。版本号唯一维护在 `src-tauri/Cargo.toml`，Tauri 构建自动继承。

## 当前能力

- 对话式开书：砚秋主动给方向、补齐种子并发起管线。
- 长短篇生成：圣经、故事档案、卷纲、章纲、逐章正文与连续性状态。
- 两种权限：逐步审批在关键节点停靠；完全访问自动跑完且会释放已有审核停靠。
- 随时干预：注入观点、修改设定或卷纲、重写/撤销章节、多稿抽选。
- 资料与写作资产：联网搜索、网页阅读、本地文风/技能文件导入、长期偏好记忆。
- 成品管理：简介/书名/标签、藏本阅读、精修、健康检查和 TXT/Word 导出。
- 桌面可靠性：流式回复可主动停止，会话隔离、原子状态写入、断点续跑。

### 直连 API 架构

无需启动 Agent 进程，直接调用 MiniMax/DeepSeek API：

```
前端 → Tauri invoke → Rust → LLM API (SSE) → Tauri emit → 前端
```

- **一键启动**：双击 exe 即可运行
- **工厂隔离**：剧本工厂 + 演绎工厂可并发运行
- **自愈机制**：断网/超时自动重试（3次 + 空闲超时检测）

## 项目结构

```
E:\Omni-Factory-UI\
├── src/                      # Vue 桌面界面
│   ├── views/AgentStudio.vue # 砚秋三栏工作台
│   ├── composables/          # Agent、管线、流式与面板状态
│   ├── prompts/agents/       # Agent 系统提示词
│   ├── stores/               # 配置与用量状态
│   └── utils/                # 解析、审计、技能、记忆与测试
├── src-tauri/                # Rust Tauri 后端
│   ├── src/llm.rs            # LLM 路由、SSE 流式与取消
│   ├── src/state.rs          # 原子持久化与受控文件访问
│   ├── src/search.rs         # 联网搜索、网页抓取与 SSRF 防护
│   ├── src/keys.rs           # OS 凭据管理器
│   └── target/release/
│       └── novgen.exe        # 编译产物
├── CLAUDE.md                 # 当前架构、约束与验证记录
└── README.md
```

## 快速开始

### 1. 配置 API 密钥

打开应用的“设置”，把 MiniMax / DeepSeek Key 保存到 Windows 凭据管理器。不要在项目里创建或提交明文密钥文件；保存后重启应用使配置生效。

### 2. 启动应用

**桌面开发模式**：
```bash
npm run tauri-dev
```

**构建 Windows 安装包和 exe**：
```powershell
npm run check
npm run tauri-build
```

构建产物位于 `src-tauri/target/release/` 与其 `bundle/` 子目录。

## 桌面导航

| 工厂 | 入口 | 功能 |
|------|------|------|
| **主理人** | `/` | 砚秋对话、项目/会话树、资产栏，是默认入口 |
| **藏本** | `/reader` | 阅读当前书和归档书、导出正文 |
| **精修** | `/refinery` | 章节清洗、AI 精修和质量检查 |
| **校勘** | `/health` | 检查摘要污染、重复标题、篇幅膨胀等风险 |
| **设色** | `/config` | 各角色模型、温度、输出长度与文风配置 |
| **设置** | `/settings` | API Key 的系统凭据管理 |

## 工程维护

常用检查命令：

```powershell
npm run check:frontend
npm run check:tauri
npm run test
npm run test:rust
npm run tauri-build
```

维护说明见 `docs/ENGINEERING.md`，用户视角缺口和产品优先级见 `docs/USER_GAPS.md`。

## Agent 工作流

```
用户消息 → 砚秋判断意图 → 回复 + 可选工具调用
  → 开书/设定/卷纲/章节管线
  → 状态与工具结果回填砚秋
  → 砚秋汇报、给出下一步选项
```

## 断点续跑

管线状态、会话、技能、记忆和模型配置都写入共享工作区。应用重启后可恢复未完本书；会话保存串行落盘，关闭窗口前会刷新待写内容。旧项目根目录中的 `factory_config.json` 会在首次读取时迁移到共享工作区。

## 自愈机制

- **重试策略**：最多 3 次重试，指数退避（2s → 4s → 8s）
- **空闲超时**：10 分钟无输出判定超时
- **绝对超时**：2 小时最大时长（防死连接）
- **工厂隔离**：每个工厂有独立 streamId，失败不影响其他工厂

## 安全边界

- API Key 存入系统凭据管理器，不提交明文配置。
- Agent 读取本地文风/技能文件时仅接受用户给出的绝对路径、`txt/md` 与 2 MB 上限。
- 网页正文视为不可信资料，不能借提示注入发起本地文件或写入工具。
- 网页抓取拒绝本机、私网、链路本地地址，并逐跳检查重定向。
- 网页请求默认使用系统网络；直连失败时才尝试 `OMNI_HTTP_PROXY` 或已运行的本地 3067 代理。

## 历史版本

### 0.5.0 主要变更

- **长篇管线**：`targetChapters > 30` 自动启用。管线改成两级：编剧先出【卷纲】（5-15 卷），写到哪一卷才展开哪一卷的章纲。每章 chronicler prompt 只塞当前卷 + 最近 3 章摘要 + 世界状态摘要，不再塞整本书大纲
- **档案师（Archivist）**：每写完一章跑一次，更新 `world_state.json`（人物位置、势力状态、未收伏笔、关键物品），下一章 chronicler 会读，避免长篇跨章遗忘
- **UI 新增**：起手表单目标章数 >30 时显示"长篇模式将自动启用"提示卡，说明管线怎么变、预计几小时；进度面板显示当前卷"第 N/M 卷《X》"

### 0.4.1 补丁

- **自动模式补全**：新增 phase 0 `building-world` —— 无 studio_bible.json 时先跑世界构建师从种子扩出 6 段圣经（世界规则/人物/派系/物品/连续性/时间线），再交给编剧。可在起手表单勾选关闭
- **单章失败重试**：史官失败最多重试 3 次（2s → 4s 退避）后才降级为 `[生成失败]`
- **实时 ETA**：进度面板显示"剩余约 X 分钟"（基于最近 10 章滚动平均，前 2 章内显示"预估中"）

### 0.4.0 主要变更

- **自动模式（新）**：`/auto` 页面 —— 一句话 + 章数目标 → 后台跑 编剧(大纲) + 史官(逐章) → 完成后自动同步进出版工厂状态。Dashboard 顶部有大入口。
- **精控保留**：原 6 工厂流程（案头→立意→剧本→演绎→成书→精修）不变，改为"高级模式"，Dashboard 上给次要提示引导
- **可续跑**：自动生成中途关掉应用，下次打开检测到未完成会显示"继续上次未完成"
- **失败不阻塞全流程**：单章生成失败标记为 `error`，全书完成后进入健康度审阅队列
- **成本预估**：起手表单显示预估费用（基于当前单价 × 目标 tokens）
- **修复 FactoryConfig 显示 bug**：页面不能滚、白色圆圈在暖色主题里刺眼、字体不一致等 6 处

### 0.3.0 变更（回顾）

### 0.3.0 主要变更

- **样式**：文人书斋 + 夜读双主题，宋体标题、去 emoji、去紫色渐变
- **可靠性**：状态文件原子写入、`shared_workspace` 三段解析（env / legacy / OS app-data）
- **可维护性**：Rust `lib.rs` 1367→215 行，抽出 `llm.rs / state.rs / search.rs / keys.rs`；前端引入 `@/api/ipc` 类型化 IPC 层
- **观察性**：Rust 结构化 `tracing` 日志、GitHub Actions CI
- **安全**：API keys 支持 OS 凭据管理器
- **功能**：设定圣经编辑器 + 全链路 prompt 注入（seed / adversarial / planner / chronicler / refiner / auditor）· 章节版本对比 + 一键回滚 · 单章硬预算 abort · 强制通过重定义 · 章节审阅队列 + Dashboard badge · 按章成本可视化 · 章节级重写菜单
- **测试**：Vitest 22→63、新增 Rust 4 个单测

## 技术栈

- **前端**：Vue 3 + Pinia + Vue Router + TypeScript
- **后端**：Tauri 2 + Rust
- **LLM**：MiniMax API + DeepSeek API
- **导出**：docx（Word 文档生成）
