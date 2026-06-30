# 架构说明（ARCHITECTURE）

本文讲清楚 Omni 的整体结构：Tauri、Vue、Phaser 三者各自管什么、怎么配合，
游戏内部又是怎么分成「场景 / 角色 / 物理 / 输入 / 游戏循环」这些模块的，以及数据如何流动。

---

## 1. 三层总览：谁负责什么

```
┌─────────────────────────────────────────────────────────────┐
│  Tauri（Rust 原生外壳）                                       │
│  · 创建桌面窗口、管理窗口生命周期                              │
│  · 内嵌系统 WebView，把前端页面加载进来                        │
│  · （未来）提供原生能力：读写存档文件、全屏切换等              │
│                                                              │
│   ┌────────────────────────────────────────────────────┐    │
│   │  WebView 里运行的前端                                │    │
│   │                                                      │    │
│   │  Vue 3（页面外壳）                                   │    │
│   │   · 标题 / 提示 / 布局等「游戏画布之外」的 DOM        │    │
│   │   · 在 onMounted 创建游戏、onBeforeUnmount 销毁游戏   │    │
│   │                                                      │    │
│   │     ┌──────────────────────────────────────────┐    │    │
│   │     │  Phaser 3（游戏本体，挂在一个 <canvas> 上）│    │    │
│   │     │   · 游戏循环 / 渲染 / 物理 / 输入 / 碰撞    │    │    │
│   │     │   · 所有「玩法」都在这里                    │    │    │
│   │     └──────────────────────────────────────────┘    │    │
│   └────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
```

一句话记忆：**Tauri 是窗口，Vue 是页面外壳，Phaser 是游戏。**
三者边界清晰——这样某一层出问题时，能快速定位是「窗口/打包问题」「页面问题」还是「玩法问题」。

---

## 2. Tauri 与前端如何配合

Tauri 本身不渲染游戏，它只做两件事：**开一个原生窗口**，**在窗口里放一个 WebView 去加载前端**。

- **开发时**（`pnpm tauri:dev`）：
  Tauri 读取 `src-tauri/tauri.conf.json` 里的 `beforeDevCommand: "pnpm dev"`，
  先帮你拉起 Vite 开发服务器（`http://localhost:5173`），
  再让窗口的 WebView 去加载这个地址。改前端代码会热更新，体验和写网页一样。
- **打包时**（`pnpm tauri:build`）：
  先执行 `beforeBuildCommand: "pnpm build"` 把前端编译成 `dist/` 静态文件，
  Tauri 再把 `dist/`（`frontendDist: "../dist"`）打进安装包，运行时 WebView 直接加载本地文件，无需联网。

> 关键约定：`vite.config.ts` 里的端口（5173）必须和 `tauri.conf.json` 的 `devUrl` 一致，否则窗口白屏。

**Rust 侧结构**（`src-tauri/`）：
- `src/main.rs`：程序入口，只调用 `omni_lib::run()`。
- `src/lib.rs`：真正的启动逻辑，`tauri::Builder::default().run(...)` 创建并运行应用。
  未来要让「前端调用本地功能」（如保存进度到文件），会在这里用 `invoke_handler` 注册 Rust 命令。
- `capabilities/default.json`：声明窗口的权限（Tauri 2 的安全模型，默认最小权限）。

---

## 3. Vue 这层为什么存在、做多少事

可能会问：游戏都在 Phaser 里，要 Vue 干嘛？

- Vue 负责**「画布之外」的一切 DOM**：标题栏、操作提示、（未来的）开始菜单、设置面板、暂停弹窗。
  这些用 HTML/CSS 写比用 Phaser 画方便得多。
- Vue 还负责**游戏实例的生命周期管理**：
  在 `App.vue` 的 `onMounted` 里调用 `createGame()` 创建 Phaser，
  在 `onBeforeUnmount` 里 `game.destroy()` 释放资源。
  这能避免「组件没了但 Phaser 还在后台空转」导致的内存泄漏。

原则：**Vue 只做外壳，绝不参与游戏内逻辑**。玩法的任何东西都不写进 Vue 组件。

---

## 4. Phaser 内部的模块划分

游戏本体在 `src/game/` 下。Phaser 用「场景（Scene）」组织一切，每个场景有固定的三段生命周期：

| 方法 | 何时调用 | 干什么 |
|------|----------|--------|
| `preload()` | 场景启动时，先于一切 | 加载资源（图片/音效/数据） |
| `create()` | 资源就绪后，一次 | 创建对象、布置关卡、注册输入 |
| `update(t, dt)` | 每一帧反复调用 | 推进玩法：移动、物理、碰撞、判定 |

> `update` 就是「游戏循环」——Phaser 每秒约 60 次调用它，构成动画与交互的心跳。

### 当前模块（Phase 0）

```
src/game/
├── main.ts          # createGame(parent)：游戏总配置（分辨率/缩放/物理/场景列表）
├── constants.ts     # 全局常量：逻辑分辨率、配色、网格尺寸（集中调参，杜绝魔法数字）
└── scenes/
    ├── BootScene.ts # 加载场景：统一 preload 资源，完成后切到 MainScene
    └── MainScene.ts # 主场景：玩法发生地。Phase 0 仅画网格 + 标题，证明能渲染
```

### 规划中的模块（随里程碑加入）

- `entities/Player.ts`：玩家角色（M1 移动、M2 跳跃）。封装小人的状态与行为，不把逻辑堆在场景里。
- `entities/Enemy.ts`：敌人（M4 巡逻 + 碰撞）。
- `systems/InputController.ts`：输入采集（键盘 → 抽象成「左/右/跳」意图），便于以后改键或加手柄。
- `level/`：关卡数据与平台布置（M3）。关卡用数据描述，和渲染分离，方便加新关。
- `ui/Hud.ts`：分数/血量 HUD（M5）。

**为什么这样分层？** 让「角色」「输入」「关卡」「UI」各自独立——
改跳跃手感时只动 Player，加新关卡时只动 level 数据，互不牵连，这是真实工程里控制复杂度的核心手段。

---

## 5. 数据如何流动

### 启动流程
```
index.html
  → src/main.ts        （createApp(App).mount('#app')）
  → App.vue onMounted  （createGame('game-root')）
  → Phaser.Game 创建    （读 main.ts 的 config）
  → BootScene.preload  （加载资源；Phase 0 为空）
  → BootScene.create   （scene.start('MainScene')）
  → MainScene.create   （画出画面）
  → MainScene.update    每帧推进（Phase 0 暂无逻辑）
```

### 每一帧的玩法数据流（M1 之后会逐步成形）
```
键盘事件
  → InputController 采集成「意图」(left / right / jump)
  → Player 据意图改自己的速度
  → Arcade 物理引擎据速度 + 重力算出新位置，并处理与平台/敌人的碰撞
  → Phaser 渲染器把新位置画到 canvas
  → （碰撞结果）更新分数/血量 → 通知 HUD 刷新
```

> 注意方向：**输入 → 角色 → 物理 → 渲染**，单向清晰。
> 不在渲染层回头改逻辑，避免「状态到处被改」的混乱。

### Phaser ↔ Vue ↔ Tauri 之间
- Phaser → Vue：少量「需要展示在 HTML 上」的状态（如最终分数、游戏结束）通过 Phaser 的事件机制（`EventEmitter`）上报给 Vue。**默认不让 Vue 频繁读游戏内部状态**，避免耦合。
- 前端 → Tauri：仅当需要原生能力（存档落地为文件、全屏）时，用 `@tauri-apps/api` 调用 Rust 命令。Phase 0 不涉及。

---

## 6. 技术选型小结（为什么不是别的）

- **为什么 Phaser 而不是自己用 Canvas 手写？** Phaser 自带场景管理、Arcade 物理、输入、精灵动画、碰撞，平台跳跃这类需求能少写大量底层代码，专注玩法。
- **为什么 Tauri 而不是 Electron？** Tauri 用系统 WebView，安装包通常只有几 MB（Electron 动辄上百 MB）；Rust 后端更省内存，适合轻量单机游戏。
- **为什么还要 Vue？** 给「游戏外的 UI」一个顺手的工具，并统一管理游戏实例生命周期；它只占很薄一层，不影响 Phaser 的主导地位。
- **为什么 TypeScript？** 类型能在编译期就抓出「拼错属性名、传错参数」这类低级错误，对依赖 AI、改动频繁的项目尤其值。
