# 全站去 AI 味 UI 清理 — 设计

日期: 2026-07-11
状态: 已批准（任务已由用户给出明确范围与验收标准，本设计确认边界并记录决策）

## 目标

清理存量视图里的 emoji 残留、美化藏本阅读器、隐藏精修工厂里指向旧"出版工厂"链路的
UI 措辞、统一按钮样式规范。**只改视图层（template/style），不动任何业务逻辑。**

## 范围边界（关键决策）

`grep` 全站后发现 emoji 分布远超任务描述举例的范围——不只是装饰性标题（📚🏠⚡），
还大量出现在 `AdversarialReview.vue` / `DirectorControl.vue` / `ChapterRenderer.vue`
的**按钮标签、日志/时间线消息参数、状态徽标**里（`logAdversarial('✅', ...)`、
`pushTimeline('system', round, '⚠️ 错误：' + msg)` 等）。

**决策：这部分不动。** 理由：
1. 这些 emoji 是作为 JS 函数参数传入的数据，不是纯 template 装饰 —— 触碰意味着改动
   业务逻辑调用点（数百处），违反任务"只改视图层，不动业务逻辑"的硬性要求。
2. `ChapterRenderer.vue`（~5900 行）已被 CLAUDE.md §7.1 标记为脆弱、需谨慎改动的文件。
3. 任务给出的明确文件清单是 NovelReader / RefineryControl / FactoryConfig / Settings /
   ProjectHealth + router meta，范围收敛到这些文件的模板/样式层改动。

## 改动清单

### 1. emoji 清除
- `src/router/index.ts`：删除全部 13 条路由 `meta.icon` 字段。已验证 `App.vue` 的
  导航栏使用自己的 `toolNav`/内联数组（含 stroke SVG path），从未读取
  `route.meta.icon` —— 该字段是死代码，直接删除不影响任何渲染。
- `src/views/reader/NovelReader.vue`：书架标题、加载态、空态文案、书籍占位封面图标、
  刷新/设置头部按钮的 emoji 全部去除或替换为 stroke SVG（复用 App.vue 已有的
  book-open / gear path，保持全站图标风格一致）。

### 2. NovelReader.vue 美化
- 书架卡片：serif 书名、`var(--radius-lg)` 圆角、`var(--shadow-sm)`/hover
  `var(--shadow-md)`（多数已具备，重点是替换占位图标 + 微调卡片内间距）
- 正文阅读区：`.content-inner` 最大宽度 800px→720px，行高默认 1.8→1.9，
  段落间距和 `font-family: var(--font-serif)` 显式化
- 章节列表行距/hover 态微调
- 功能不动：导出对话框、删除、多书切换、阅读设置面板全部保留

### 3. RefineryControl.vue 工厂残留隐藏
- 控制台按钮 emoji 前缀（🔧📥🔄📄🍅）全部去除，仅保留文字标签
- "导入出版工厂（全部）"→"读取当前书稿（全部）"，"出版工厂"标签页→"当前书稿"，
  相关空态提示文案同步软化。**只改按钮/提示文案，`importFromPublishing` 等函数名
  和调用逻辑不动**
- `.btn-console` 补充显式 `height: 36px`，按钮间距统一 8px

### 4. 按钮规范统一
- FactoryConfig.vue：`.btn` 补 `height: 36px`
- Settings.vue：唯一的保存按钮补 `height: 40px` + `margin-top`，避免贴底
- ProjectHealth.vue：现状已基本合规（`.icon-button` 38px、`.review-jump` 小型 ghost
  pill），核实无溢出问题，不做结构改动

## 验证

`vue-tsc --noEmit` 0 错 + `vitest run` 232 全绿 + `vite build` 成功。
