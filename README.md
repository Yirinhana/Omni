# Omni-Factory-UI 演绎工厂

基于 Tauri + Vue 3 的 AI 多智能体小说工厂。

## 核心创新

### 模型智能路由

不同角色使用不同架构的 LLM，打破同源盲区：

| 角色 | 模型 | 架构 | 职责 |
|------|------|------|------|
| **编剧** | MiniMax-M2.7 | 国内 | 创意发散，擅长中文叙事 |
| **审稿** | MiniMax-M2.7 | 国内 | 逻辑收敛，评分把关 |
| **总导演** | MiniMax-M2.7 | 国内 | 场景调度，角色分配 |
| **演员A/B** | MiniMax-M2.7 | 国内 | 角色演绎，对话生成 |
| **监制** | DeepSeek-V4-Flash | 国际 | 质量审计，逻辑审核 |
| **史官** | DeepSeek-V4-Pro | 国际 | 文学渲染，章节撰写 |
| **编辑** | MiniMax-M2.7 | 国内 | 文本润色，去 AI 味 |

**技术亮点**：编辑 + 监制使用不同架构模型，叙事逻辑差异能互相发现盲区。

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
├── src/                      # Vue 前端源码
│   ├── views/
│   │   ├── phase1/           # 剧本工厂（对抗审核）
│   │   ├── phase3/           # 演绎工厂（总导演调度）
│   │   └── rendering/        # 出版工厂（导出章节）
│   ├── composables/
│   │   └── useAgentStream.ts # 流式调用 + 思考过滤 + 自愈重试
│   ├── utils/
│   │   └── projectHealth.ts  # 项目健康度诊断规则
│   └── api/
│       └── llm.ts            # 直连 LLM API 封装
├── src-tauri/                # Rust Tauri 后端
│   ├── src/
│   │   └── lib.rs            # 模型路由 + SSE 流式 + 状态持久化
│   └── target/release/
│       └── omni-factory.exe  # 编译产物
├── docs/                     # 工程维护与用户缺口记录
├── api_keys.example.json     # API 密钥模板
└── api_keys.json             # API 密钥配置（本地文件，不提交）
```

## 快速开始

### 1. 配置 API 密钥

在项目根目录创建 `api_keys.json`：

```json
{
  "minimax_api_key": "你的 MiniMax API Key",
  "deepseek_api_key": "你的 DeepSeek API Key"
}
```

### 2. 启动应用

**开发模式**：
```bash
cd E:\Omni-Factory-UI
npm run dev
```

**生产模式**：
```powershell
# 编译
npm run build
cargo build --release

# 启动
Start-Process E:\Omni-Factory-UI\src-tauri\target\release\omni-factory.exe
```

### 3. 快速演示

Dashboard 提供"快速演示"按钮，加载预置示例剧本，5 分钟内体验完整流程。

## 三工厂导航

| 工厂 | 入口 | 功能 |
|------|------|------|
| **剧本工厂** | `/script` | 种子 → 编剧 → 审稿 → 监制，通过阈值后生成大纲 |
| **演绎工厂** | `/production` | 加载大纲 → 总导演调度 → 演员演绎 → 史官撰写章节 |
| **出版工厂** | `/publishing` | 章节 → 导出 Word/EPUB/TXT |
| **精修工厂** | `/refinery` | 导入章节 → 清洗段落 → AI 精修 → 质量检查 |
| **项目健康度** | `/health` | 汇总状态文件，检查强制通过、摘要污染、重复标题、篇幅膨胀等风险 |

## 工程维护

常用检查命令：

```powershell
npm run check:frontend
npm run check:tauri
npm run build
```

维护说明见 `docs/ENGINEERING.md`，用户视角缺口和产品优先级见 `docs/USER_GAPS.md`。

## 工作流程（演绎工厂）

```
开始演绎 → 总导演解析场景 → 创建角色
  ↓
逐场景循环：
  总导演旁白开场
  ↓
  逐事件循环：
    总导演旁白引出事件
    演员A演绎（MiniMax）
    演员B演绎（MiniMax）
    监制实时检查（DeepSeek）
    总导演判定（next_event / redo_actor / next_scene）
  场景完成 → 保存检查点
  ↓
全部场景演绎完成
  ↓
史官统一撰写全部章节（DeepSeek Pro）
  ↓
导出章节（出版工厂）
```

## 断点续跑

演绎过程中自动保存检查点至 `production_factory_state.json`。重启应用后检测到可恢复状态，"继续演绎"按钮亮起。

## 自愈机制

- **重试策略**：最多 3 次重试，指数退避（2s → 4s → 8s）
- **空闲超时**：10 分钟无输出判定超时
- **绝对超时**：2 小时最大时长（防死连接）
- **工厂隔离**：每个工厂有独立 streamId，失败不影响其他工厂

## 已知问题

1. **MiniMax 思考内容泄漏**：模型会输出思考过程，已在 `useAgentStream.ts` 的 `filterThinkingContent` 中过滤
2. **角色解析正则 bug**：`===演员A===` 结尾有内容时正则无法匹配，需修复 `DirectorControl.vue`

## 版本

当前版本：0.5.0  
构建产物：`Omni-Factory_0.5.0_x64-setup.exe`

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
