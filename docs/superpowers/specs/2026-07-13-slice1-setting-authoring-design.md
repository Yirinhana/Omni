# 刀一 · 设定制作权 + 译官 subagent（细化 spec）

> 版本：v1.0
> 日期：2026-07-13
> 上位：`2026-07-13-novgen-agent-rooted-charter.md` §4 刀一
> 状态：设计待用户过目 → 转 writing-plans

---

## 1. 目标

让砚秋能把"和用户谈定的散文设定"**定稿为全书地基**，管线在此地基上只写正文、不再另开设定。直接根治《神尸大陆》实测暴露的两个致命问题：

1. 富种子被 `set_seed` 压成一句话丢弃 → 管线拿一句话从零重造、canon 阶段另开设定。
2. canon 输出截断被误诊为"缺 cards" → 长篇硬停。

**范围边界**：本刀只做"设定制作权 + 译官 + 管线跳过生成 + canon 截断根治 + 救回神尸大陆"。砚秋人设/引导 UX/自然语言呈现留刀二；管线全面工具化/章节权/资产全可见留刀三。

---

## 2. 已定设计决策

- **D1 = 甲（已拍板）**：散文设定**原样**作为权威圣经本体注入正文，译官**不翻译圣经**。译官只额外派生"管线硬需要"的结构化 canon。保用户原文不被稀释，贴合"只呈自然语言"。
- **D2 译官落位**：刀一复用现有管线调用基建 + 一个**专用接地翻译 prompt 模块**（`src/prompts/agents/structor.ts`），role 先复用 `Architect`（避免动 Rust factory_config）。是否提升为一等公民 `structor` 角色（独立模型路由）作为快随其后，本刀不做。
- **D3 圣经存储**：新增权威留底文件 `authored_setting.md`（纯散文，非 JSON）。它存在即"设定已定稿"的信号。旧的 `studio_bible.json` 六段结构在"已定稿"路径下不再使用（仅遗留自动生成路径用）。

---

## 3. 架构与数据流

```
构思期（刀二做人设，本刀先跑通机制）
  用户 + 砚秋 谈定散文设定（如 v2.0 文档）
        │
        ▼  砚秋调 author_setting（args: 散文全文）
  ┌─────────────────────────────────────────────┐
  │ executeAction: author_setting               │
  │  1. atomic 写 authored_setting.md（散文原样）│
  │  2. 译官（structor prompt / Architect role）│
  │     从散文派生结构化 canon —— 分段+接地+截断感知 │
  │  3. atomic 写 story_canon.json              │
  │  4. 回自然语言摘要（buildCanonDigest）       │
  └─────────────────────────────────────────────┘
        │
        ▼  出文件即审批（沿用现有 awaiting-*-review 语义）
  用户过目 canon 摘要 → 放行
        │
        ▼  砚秋发车（start，authored 模式）
  runPipeline:
    loadStudioContext 读到 authored_setting.md → bibleText=散文原文, hasBible=true → 跳过世界构建
    story_canon.json 已在 → 跳过 canon 生成
    → 直接进卷纲 → 逐章写作（散文设定 + canon 双注入）
```

### 3.1 圣经注入改造（`loadStudioContext`, useAutoNovel.ts:452）
优先读 `authored_setting.md`：非空则 `bibleText = 其全文`（逐字，不经 `formatStudioBibleForPrompt`），`hasBible = true`。读不到再回退现有 `studio_bible.json` 逻辑。**这样 `hasBible` 闸门自动让管线跳过世界构建，散文原文逐字进每章 prompt。**

### 3.2 译官派生 canon（重构 `buildStoryCanon`/`buildStoryCanonOnce`, :899/:915）
- 输入从"seed + 生成的 bibleText"改为"**authored 散文全文**"。
- **接地硬约束**（新 `structor.ts` prompt）：只准从散文里抽取已有人物/设定填 canon 卡，**禁止发明散文中不存在的角色、力量、结局**；主角名必须与散文一致（根治"林渊/苏娅/观测者碎片"）。
- **分段生成防截断**：① 主角卡 + major 卡；② secondary 卡 + roster；③ villainPlan + mysteries + endingDirection。分段各自 `maxTokens` 充足，合并成 `StoryCanon`。
- **覆盖率/一致性校验**：派生完断言主角名 ∈ 散文、卡数 ≥ 阈值、无空 cards；不达标带具体反馈重试一次。

### 3.3 canon 截断误诊根治（:927-928）
- 解析失败时先判**截断**（JSON 未闭合/尾部残缺）vs **真缺失**。
- 截断 → 针对缺失分段**补写**（续问该段），不再整体重试、不再报"缺 cards"。
- 报错文案如实区分"输出被截断（已补写/补写失败）"与"结构不符"。

### 3.4 发车不清设定（`start`, useAutoNovel.ts:1914-1939）
- 新增 authored 感知：设定已定稿（`authored_setting.md` 存在 / 新 option `authored: true`）时——
  - **跳过** 1930-1939 的"新种子清圣经/canon"分支（否则一发车就把定稿清了）。
  - 传 `autoBuildBible: false`：管线不自动扩圣经、不自动建 canon（都已由译官定稿）。
- `set_seed` 流程保持：种子仍存基本盘（题材/章数/风格/一句话钩子），但**设定真身在 authored_setting.md + story_canon.json**，不再依赖 seedSentence 承载世界观。

---

## 4. 砚秋工具面（五处同步）

### 新增 `author_setting`
- **语义**：把谈定的散文设定定稿为全书地基（写 authored_setting.md + 派生 canon）。属"出文件"，触发审批。
- **args**：`{ setting: string }`（散文全文，自然语言）。
- 五处同步：
  1. `agentActions.ts`：`AgentActionName` + `ACTION_NAMES` 白名单 + `validateAction`（`setting` 非空）
  2. `useAgentChat.ts::executeAction`：写 md + 调译官 + 写 canon + 回摘要
  3. `useAgentChat.ts::humanizeToolName`：`author_setting` → "定稿设定"
  4. `useAgentChat.ts::ACTION_TOUCHED_FILES`：`['authored_setting.md', 'story_canon.json']`
  5. `concierge.ts` 工具表：何时用（谈定设定后）、不发明只落定
- **注意**：留痕/摘要一律自然语言，canon 的 JSON 不得出现在对话里（刀二"只呈自然语言"的先行遵守）。

### 复用 `update_canon`（已存在）
- 保持：砚秋对已定稿 canon 的定点增删改（"把莱娜入狱罪名改成抗命罪"）。确认其走接地路径、类型化 + atomic 落盘。

### 散文圣经的后续修订
- 刀一以 `author_setting` 幂等替换（再定稿一次即覆盖）承载；细粒度散文编辑工具留后续。

---

## 5. 救回《神尸大陆》
- v2.0 散文原文在 `agent_chat_c-1783786596829-avv9g.json`（消息 181）。它死在 canon、零正文，可干净重来。
- 步骤：定位该书状态 → `author_setting`(v2.0 全文) → 译官派生 canon（莱娜·灰帽 / 神尸大陆，接地校验通过）→ 用户过目 → authored 模式 `start` 发车只写正文。
- 验收：canon 主角为"莱娜·灰帽"（非"林渊/苏娅"）；圣经注入含神尸/领恩/洋葱原文；卷纲/首章不泄底（前期零神尸词汇——沿用连贯性 sanity check）。

---

## 6. 错误处理
- 译官派生失败（接地校验不过/截断补写失败）：**不静默降级**，如实回自然语言告知砚秋→用户，停在"设定未定稿"，不发车（长篇无 canon 不允许开写，与现有纪律一致）。
- 写盘一律 `atomic_write`（Rust）/`writeSharedFile`（前端）。
- 余额/认证类错误：沿用 `classifyErrorKind` 直接上抛，不空转重试。

---

## 7. 测试
- 纯函数带 vitest：截断判定（`isTruncatedJson`）、canon 接地校验（主角名 ∈ 散文、卡覆盖率）、canon 分段合并。放 `src/utils/` 同名 `.spec.ts`。
- 译官 prompt 是纯字符串，不测。
- 真机验收：CDP 跑"定稿设定→过目→发车→首章"，读 `story_canon.json`/`authored_setting.md`/`auto_novel_state.json` 断言。

---

## 8. 不做 / 留后续
- 译官提升为一等 `structor` 角色（独立模型路由）——快随，非本刀。
- 细粒度散文圣经编辑工具——后续。
- 砚秋人设/引导 UX/md 美化/资产全可见——刀二、刀三。
- chatStream 掉线修复——旁支，独立。

---

## 9. 已定：散文来源 = 逐字采用（用户 2026-07-13 拍板）
`author_setting` 落盘的散文，**逐字采用用户确认的原文**，砚秋不得改写/润色重述。她在构思期可口头提修改建议，但一旦定稿，`authored_setting.md` 存的就是用户确认的那份字，一字不动。译官只在此原文之上派生结构化 canon，不回改散文。
