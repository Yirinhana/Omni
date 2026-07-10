# NovGen UI 重设计方案 — 书斋风格现代化 + Agent 对话优先

> 版本: v2.0-draft
> 日期: 2026-07-10
> 原型文件: `design-prototypes/01-dashboard.html` ~ `05-agent-home.html`
> 状态: 待确认

---

## 1. 设计目标

将 NovGen 的 UI 从**当前状态**提升为**现代 Agent 对话优先**的工作台模式，同时**保留并现代化传统书斋美学**：

- 首页即 Agent 对话（类似现代 AI IDE 的三栏布局）
- 保留宣纸 / 松烟墨 / 朱砂的色彩体系（这是产品的独特辨识度）
- 提升和谐度：更大的圆角、更宽松的间距、更克制的装饰
- 保留暗色模式（烛下抄书）

## 2. 设计原则

| 原则 | 说明 |
|------|------|
| 对话优先 (Dialog-First) | 首页就是 Agent 对话，所有工作从对话入口发起 |
| 书斋现代 (Modernized Literati) | 保留文斋美学基因，用现代设计手法提升品质感 |
| 克制 (Restraint) | 不堆砌装饰，让内容本身成为主角 |
| 层次 (Hierarchy) | 通过字重、色彩对比建立清晰信息层级 |
| 渐进 (Progressive) | 可以逐页面迁移，新旧 token 共存过渡 |

## 3. 核心变化

### 3.1 架构变化：首页 = Agent 对话

**当前**: Dashboard (案头) 是首页，Agent Studio 是独立路由
**改为**: Agent 对话工作台成为首页，传统 Dashboard 功能内联到对话工作台的侧栏和右侧面板

```
当前路由结构:                    新路由结构:
/ (Dashboard)                    / (Agent Home = 三栏工作台)
/auto (AutoNovel)                /auto (一键生成，不变)
/agent (AgentStudio)             ← 合并入首页
/studio (NovelStudio)            /studio (创作中台，不变)
/script (剧本工厂)                /script (不变)
/production (演绎工厂)            /production (不变)
/publishing (出版工厂)            /publishing (不变)
/refinery (精修工厂)             /refinery (不变)
/reader (阅读器)                /reader (不变)
/health (校勘)                   /health (不变)
/config (设色)                   /config (不变)
/settings (设置)                 /settings (不变)
```

### 3.2 样式变化：书斋现代化

| 维度 | 当前值 | 新值 | 原因 |
|------|--------|------|------|
| `--radius` | 2px | 6px | 2px 太尖锐，缺乏现代感 |
| `--radius-lg` | 4px | 10px | 卡片需要更柔和的边角 |
| `--accent-subtle` | 无 | `rgba(140,42,26,0.08)` | 需要淡色朱砂背景用于高亮区域 |
| 间距 | 偏紧凑 | 增加 30-50% | 更宽松的留白提升品质感 |
| 阴影 | 几乎不用 | 适度使用 (alpha ≤ 0.08) | 静态卡片可用微阴影增强层次 |
| 圆角全量 | 无 | `9999px` | 胶囊按钮、头像等需要 |

**保留不变的**: 所有颜色值（宣纸底/松烟墨/朱砂/青瓷/赭黄/深绛）、字体栈、CSS 变量命名。

## 4. Design Token 体系

### 4.1 颜色系统（与现有完全一致，仅新增 1 个 token）

```css
/* 日间模式 — 完全保留 */
--bg:            #f6f1e6;    /* 宣纸底 */
--bg-secondary:  #efe8d8;    /* 次级面 */
--bg-tertiary:   #e6dcc4;    /* 卡片凹陷 */
--surface:       #ede4cd;
--border:        #cbbf9f;    /* 界格线 */
--border-strong: #a8996f;
--text:          #1a1613;    /* 松烟墨 */
--text-secondary:#453b30;
--text-muted:    #8a7d68;
--accent:        #8c2a1a;    /* 朱砂 */
--accent-hover:  #a83c2a;    /* 印章红 */
--success:       #4a6b5c;    /* 青瓷 */
--warning:       #a86a20;    /* 赭黄 */
--danger:        #7a2118;    /* 深绛 */

/* ★ 新增 token */
--accent-subtle: rgba(140,42,26,0.08);  /* 朱砂淡底 — 用于 hover/highlight 背景 */

/* 夜读模式 — 完全保留 */
--bg:            #1a1712;
--bg-secondary:  #221d17;
--bg-tertiary:   #12100c;
--surface:       #2a241c;
--border:        #3d3529;
--border-strong: #5b4f3d;
--text:          #ede4d0;
--text-secondary:#b8a884;
--text-muted:    #6e6250;
--accent:        #c14028;
--accent-hover:  #d55238;
--success:       #7a9b8a;
--warning:       #d19244;
--danger:        #b8402f;
```

### 4.2 圆角系统（现代化，保留命名）

```css
--radius:        6px;      /* 从 2px 提升 — 小元素 */
--radius-lg:     10px;     /* 从 4px 提升 — 卡片、面板 */
--radius-full:   9999px;   /* 新增 — 胶囊按钮、头像 */
```

### 4.3 阴影系统（新增）

```css
--shadow-sm:  0 1px 3px rgba(26,22,19,0.06);
--shadow-md:  0 2px 8px rgba(26,22,19,0.08);
--shadow-lg:  0 8px 24px rgba(26,22,19,0.10);
```

规则: 静态卡片 shadow alpha ≤ 0.08，仅浮层（modal/dropdown）可用 shadow-lg。

### 4.4 字体系统（完全保留）

```css
--font-serif:  'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', serif;
--font-sans:   'Noto Sans SC', 'Source Han Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif;
--font-mono:   'JetBrains Mono', 'SF Mono', Consolas, monospace;
```

字体使用规范:
- 页面标题 / 导航标签 / 区域标题: `var(--font-serif)`
- 正文 / 表单 / UI 控件: `var(--font-sans)`
- 数据 / 代码 / 日志: `var(--font-mono)`

### 4.5 间距系统（新增规范）

基于 4px 网格，间距普遍增加 30%:

```css
--space-1:  4px
--space-2:  8px
--space-3:  12px
--space-4:  16px
--space-5:  20px
--space-6:  24px
--space-8:  32px
```

卡片内间距: `var(--space-5)` (20px)，而非当前的 12-14px。

## 5. 页面结构

### 5.1 全局导航

**移除** 现有的顶部 header + workflow bar + cost bar 三段式。

**改为**: 导航功能完全由左侧面板承担（三栏布局的一部分）。

Header 仅保留一个极简顶栏（可选）:
- 高度: 40px
- 内容: 印章 logo + "演绎工厂" + 右侧状态区（连接状态 + 主题切换）
- 底色: `var(--bg-secondary)`, 底部 border

### 5.2 三栏布局（首页 / Agent Home）

这是核心架构变化。参考 Trae IDE 模式:

```
┌──────────┬───────────────────────────┬───────────┐
│ 左侧导航   │        主工作区              │  右侧资产   │
│ 200px     │         flex: 1             │  260px    │
├──────────┤                           ├───────────┤
│ [印章logo]│  [任务标题 + 状态 + 操作]      │  作品资产    │
│           │                           │            │
│ 新建任务   │  对话消息流                  │  设定圣经 ✓  │
│ 进行中 ●   │  (系统/用户/Agent 三种气泡)    │  故事圣经    │
│ 已完成     │                           │  世界状态    │
│           │                           │            │
│ ── 工具 ──│                           │  ── 卷纲 ── │
│ 阅读器     │                           │  第1卷 ✓    │
│ 精修工厂    │                           │  第2卷 ✓    │
│ 校勘       │                           │  第3卷 ●    │
│ 设色       │                           │  第4卷      │
│ 设置       │                           │            │
│           │  [输入框]         [发送]     │  ── 章节 ── │
│ [日/夜切换]│                           │  最近章节    │
└──────────┴───────────────────────────┴───────────┘
```

#### 左侧导航面板 (200px)

- 印章 logo: 保留现有 SVG（方形印章 + "演"字），朱砂色
- 任务区: 新建任务 / 进行中（带脉冲圆点）/ 已完成
- 工具区: 5 个导航项（阅读器/精修/校勘/设色/设置），使用 stroke SVG 图标
- Active 态: 左侧 2px 朱砂竖条 + `var(--accent-subtle)` 背景
- 底部: 日/夜主题切换按钮

#### 中间工作区 (flex: 1)

- 任务标题栏: 任务名 + 进度信息 + "发布"按钮
- 对话消息区: 可滚动，三种消息类型
  - 系统消息: 左对齐，`var(--bg-secondary)` 底，朱砂色左边框
  - 用户消息: 右对齐，`var(--accent)` 底，浅色文字
  - Agent 回复: 左对齐，白色卡片，内含结构化信息
- 输入区: textarea + 发送按钮，sticky 在底部

#### 右侧资产面板 (260px)

- 资产导航列表（设定圣经/故事圣经/世界状态，带状态 badge）
- 可折叠卷纲列表（完成/进行中/未展开）
- 最近章节列表（5 章 + "查看全部"链接）
- 底部统计（总字数 + 成本）

### 5.3 响应式断点

| 断点 | 左侧面板 | 右侧面板 |
|------|---------|---------|
| ≥ 1024px | 固定 200px | 固定 260px |
| 768px ~ 1024px | 固定 200px | 抽屉式覆盖层 |
| < 768px | 汉堡菜单 + 抽屉 | 隐藏 |

## 6. 组件规范

### 6.1 按钮

| 变体 | 样式 | 用途 |
|------|------|------|
| Primary | 实心朱砂底浅色字，圆角 6px，高度 40px | 主操作（发车、保存、发布） |
| Secondary | `var(--bg-tertiary)` 底，圆角 6px | 次要操作 |
| Ghost | 透明底，`var(--text-muted)` 文字 | 辅助操作（取消、返回） |
| Danger | `var(--danger)` outline | 危险操作（停止、删除） |
| Pill | 胶囊形 `radius-full` | 选项切换 |

### 6.2 卡片

- 底色: `var(--bg-secondary)` 或 `var(--surface)`
- 边框: `1px solid var(--border)` (优先) 或 `var(--shadow-sm)` (可选)
- 圆角: `var(--radius-lg)` (10px)
- 内间距: 20px

### 6.3 Badge

- 高度: 22px, 圆角: `var(--radius)` (6px)
- 字号: 11px, 字重: 600
- 变体: 默认 (bg-tertiary) / 成功 (青瓷 tint) / 朱砂 tint

### 6.4 消息气泡

- 系统消息: `var(--bg-secondary)` 底 + 左侧 3px 朱砂 border
- 用户消息: `var(--accent)` 底 + `var(--bg)` 浅色文字（暗色模式下为白色）
- Agent 回复: 白色/`var(--surface)` 卡片 + `var(--shadow-sm)`

### 6.5 进度条

- 高度: 4px (细) / 6px (粗)
- 底色: `var(--bg-tertiary)`
- 填充: `var(--accent)` (朱砂色渐变)
- 可选: shimmer 扫光动画

### 6.6 Toggle Switch

- 保持 iOS 风格圆角药丸
- 关闭: `var(--bg-tertiary)` + 白色 thumb
- 开启: `var(--accent)` + 白色 thumb

## 7. 交互规范

### 7.1 动画时长

| 交互 | 时长 | 缓动 |
|------|------|------|
| 按钮/卡片 hover | 150ms | ease |
| 手风琴展开/折叠 | 200ms | ease |
| 面板滑入/滑出 | 250ms | ease-out |
| 主题切换 | 200ms | ease |
| Toast 出现/消失 | 300ms | ease-in-out |

### 7.2 微交互

- 卡片 hover: `translateY(-1px)` + 微阴影加深（克制，不浮太高）
- 输入框 focus: `border-color: var(--accent)` + `box-shadow: 0 0 0 3px var(--accent-subtle)`
- 导航 active: 左侧 2px 朱砂竖条滑入
- 进行中状态: 朱砂色脉冲圆点（柔和呼吸灯，不是高频闪烁）
- Typing 指示器: 墨滴风格三点动画（圆点从上到下渐入，墨色渐深）

### 7.3 状态反馈

- Loading: 骨架屏（长列表）或三墨滴动画（短时）
- 成功: 短暂青瓷色 check flash
- 错误: 内联深绛色提示文字
- 进度: 朱砂色进度条 + 百分比

## 8. 图标规范

- **不用 emoji**（CLAUDE.md 硬性规定）
- 使用 stroke-based SVG 图标（线宽 1.5px）
- 颜色: `currentColor` 继承父级
- 尺寸: 16px (内联) / 20px (按钮/导航)
- 风格: 与书斋风格协调 — 线条不要太细（保持 1.5px），转角圆滑

图标映射:

| 功能 | 图标 |
|------|------|
| 新建任务 | 加号 (plus) |
| 阅读器 | 书本 (book-open) |
| 精修工厂 | 笔刷 (paintbrush) |
| 校勘 | 指南针 (compass) |
| 设色 | 调色板 (palette) |
| 设置 | 齿轮 (gear) |
| 发送 | 箭头向上 (arrow-up) |
| 折叠/展开 | chevron-down/up |
| 关闭 | x-mark |
| 暂停 | pause |
| 播放/继续 | play |
| 停止 | stop (方框) |
| 日间模式 | sun |
| 夜读模式 | moon |
| 已完成 | circle-check |
| 进行中 | circle-dot (pulsing) |

## 9. 原型文件索引

| 文件 | 内容 | 状态 |
|------|------|------|
| `01-dashboard.html` | 案头首页 (Apple 风格，v1 方案，已废弃) | superseded |
| `02-auto-novel.html` | 一键生成页 (Apple 风格，需更新为书斋) | needs-update |
| `03-agent-studio.html` | 主理人对话 (Apple 风格，已废弃) | superseded |
| `04-config-settings.html` | 设色+设置 (Apple 风格，需更新为书斋) | needs-update |
| **`05-agent-home.html`** | **Agent 对话首页 (书斋现代化，v2 方案)** | **current** |

## 10. 实施优先级

### P0 — 架构重组
1. 新增 `/` 路由的 Agent Home 视图（三栏布局）
2. 更新 CSS 变量（`--radius` 6px, `--radius-lg` 10px, `--accent-subtle`, shadow tokens）
3. Logo/导航从顶部 header 迁移到左侧面板

### P1 — 核心体验
4. Agent Home 对话组件（消息气泡 / 种子确认卡片 / 进度报告）
5. 右侧资产面板（卷纲列表 / 章节列表 / 资产导航）
6. 左侧导航面板（任务管理 + 工具列表）

### P2 — 其他页面适配
7. AutoNovel 视觉更新（应用新 token）
8. FactoryConfig / Settings 视觉更新
9. NovelReader / RefineryControl 视觉更新
10. Modal 组件更新（`modal.css` 应用新圆角和阴影）

### P3 — 打磨
11. 全局微交互动画
12. 响应式断点适配
13. 虚拟滚动（800 章场景）
14. 旧页面渐进式迁移

## 11. 注意事项

1. **不改动业务逻辑** — 仅视觉层 (CSS/template)
2. **IPC / Pinia / 路由路径** 全部不变
3. **渐进迁移** — 新旧 CSS 变量可共存（新增 `--accent-subtle` 等不影响现有代码）
4. **书斋色彩是产品辨识度** — 不替换为蓝色或其他配色方案
5. **`/agent` 路由可保留为独立入口**，也可合并到 `/`，由实现者决定
6. **v1 原型文件 (01~04) 保留作参考**，但设计方案以 v2 (05) 为准
