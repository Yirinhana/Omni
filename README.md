# Omni · 像素探索

一个 **2D 横版像素动作探索桌面游戏**（类银河恶魔城的极简版）。
你操控一个像素小人，在一张布满平台的地图里左右移动、跳跃、躲避敌人、收集道具，
最终抵达终点过关。

> 现在处于 **Phase 0（项目骨架）** 阶段：游戏窗口能打开、能显示一个空场景。
> 小人、物理、关卡、敌人、道具会在后续里程碑（M1–M6）里逐步加入。

---

## 这游戏是什么 / 怎么玩

- **类型**：单机、纯本地、不联网的 2D 横版动作探索游戏。
- **目标**：在地图里探索，跳过平台、避开敌人、捡道具加分，走到终点过关。
- **操作（规划中，随里程碑逐步实现）**：
  - `←` / `→` 或 `A` / `D`：左右移动
  - `空格` / `↑`：跳跃
  - 碰到敌人会受伤/重置，捡到道具加分
- **美术**：先用**纯色方块**占位，重点是把「玩法」跑通，好玩之后再美化。

---

## 用什么技术做的（一句话版）

| 层 | 技术 | 干什么 |
|----|------|--------|
| 桌面外壳 | **Tauri 2**（Rust） | 把网页游戏装进一个真正的桌面窗口，可打包成 exe / app |
| 页面外壳 | **Vue 3 + Vite** | 负责窗口里的标题、提示、布局，并挂载游戏画布 |
| 游戏本体 | **Phaser 3** | 游戏循环、渲染、物理、输入、碰撞——玩法都在这里 |

**为什么这么选？**
- Phaser 是成熟的 2D 游戏引擎，自带 Arcade 物理与场景系统，做平台跳跃最省力。
- Tauri 比 Electron 体积小得多（用系统自带的 WebView 而非打包整个 Chromium），
  且能用 Rust 写原生能力，适合做轻量桌面游戏。
- Vue 只做很薄的一层外壳，不抢 Phaser 的活，职责清晰。

更详细的架构与数据流见 [`ARCHITECTURE.md`](./ARCHITECTURE.md)；
里程碑与验收标准见 [`ROADMAP.md`](./ROADMAP.md)。

---

## 环境要求

- **Node.js** ≥ 18（推荐 20/22）与 **pnpm**（或 npm）
- **Rust** 工具链（`rustup`，含 `cargo`）—— 仅「以桌面窗口运行/打包」时需要
- **操作系统原生 WebView 依赖**（仅桌面模式需要）：
  - Windows：WebView2（Win10/11 一般自带）
  - macOS：系统自带 WKWebView，无需额外安装
  - Linux：需要 `webkit2gtk-4.1` 与 `libsoup-3.0` 等开发库
    （Ubuntu 例：`sudo apt install libwebkit2gtk-4.1-dev libsoup-3.0-dev build-essential`）

> 只想在浏览器里快速看游戏画面、调玩法时，**只需要 Node + pnpm**，不需要 Rust。

---

## 快速开始

```bash
# 1) 安装前端依赖
pnpm install

# 2A) 纯浏览器模式（最快，看玩法用）——打开 http://localhost:5173
pnpm dev

# 2B) 桌面窗口模式（真正的游戏窗口，需已装好 Rust 与系统 WebView 依赖）
pnpm tauri:dev

# 3) 打包成桌面安装包（产物在 src-tauri/target/release/bundle/）
pnpm tauri:build
```

### 验证 Phase 0 是否就绪
- 跑 `pnpm dev` 打开 `http://localhost:5173`，应看到：
  深色背景 + 参考网格 + 居中的 “OMNI / Phase 0 · 空场景就绪” 字样。
- 跑 `pnpm tauri:dev`，应弹出一个标题为「Omni · 像素探索」的桌面窗口，里面是同一画面。

---

## 目录结构（简版）

```
.
├── index.html            # 网页入口
├── src/                  # 前端 + 游戏代码（Vue + Phaser）
│   ├── main.ts           # Vue 应用入口
│   ├── App.vue           # 外壳组件：挂载/销毁 Phaser 游戏
│   └── game/             # Phaser 游戏本体
│       ├── main.ts       # 游戏配置工厂（createGame）
│       ├── constants.ts  # 全局常量（分辨率、配色、网格）
│       └── scenes/       # 场景：BootScene（加载）/ MainScene（玩法）
├── src-tauri/            # Tauri 桌面外壳（Rust）
│   ├── src/              # main.rs / lib.rs
│   ├── tauri.conf.json   # 窗口标题、尺寸、构建命令等
│   └── icons/            # 应用图标
├── ARCHITECTURE.md       # 架构说明
└── ROADMAP.md            # 里程碑与验收标准
```

完整结构与各模块职责见 [`ARCHITECTURE.md`](./ARCHITECTURE.md)。

---

## 开发约定

- **版本控制**：Git 全程跟踪；提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/)
  （如 `feat:`、`fix:`、`docs:`、`chore:`）。
- **分支**：每个里程碑开独立分支开发，完成并确认后合并。
- **版本号**：遵循 [语义化版本](https://semver.org/lang/zh-CN/)，当前 `0.0.1`（骨架期）。
- **节奏**：每个里程碑 设计 → 实现 → 自测 → 提交，且结束时游戏都能实际打开、看到当前成果。
