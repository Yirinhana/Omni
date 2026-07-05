# 故事 Canon（权威事实层）设计 · 核心地基

**日期**：2026-07-05
**状态**：设计已与用户敲定，待写实施计划
**范围**：核心地基（前置定稿 canon + 身份/动机钉死 + 监制审表 + 注入规划/写作 + 机械校正）。**不含**：每章正文的 LLM 语义校验闸、动态收束、这本 800 章的存量补救——各自后续单独出 spec。

---

## 0. 为什么做这个（一句话背景）

一次 800 章（234 万字）自动跑批，经四份只读审计确认**系统性崩坏**：主角母亲被安了 13 个名字、父亲 3 个、诺拉同时是爹又是妈、厄瑞斯序列号在 9/11/13/3 之间跳、塞莉娅 156/104/47、奈落跟主角的关系在弟/伯/哥/父之间变、厄瑞斯的追猎动机给了 4 个互斥版本、反派净化协议目的来回震荡、结局段角色反复死而复活。

**根因（架构层）**：
1. 设定圣经是**静态**的，只含开局已知角色；靠剧情揭示的角色（母亲/父亲/幕后）没有任何一层把身份钉死，每卷用到就**重新编**。
2. 世界状态是**有损滚动摘要**（~1858 字），死亡等永久事实进入休眠后被压缩抹掉。
3. **规划层（卷纲/章纲展开）不消费世界状态**，矛盾在规划期就被写进章纲。
4. 全程**只记录不校验**，`continuity` 角色定义了却没接进自动管线。

这份地基针对 1/2/3，并引入表级语义审校。

---

## 1. 新产物：`story_canon.json`

存于 shared workspace，走前端 `writeSharedFile`/`readSharedFile`（现有通用 IPC，**无需新 Rust 命令**）。结构：

```jsonc
{
  "version": 1,
  "updatedAt": "ISO",
  "pinned": {                         // 前置定稿，开局产出后基本不变
    "familyTree": {                   // 显式家谱，一次定死
      "protagonist": "洛娅·克洛诺斯",
      "mother": { "name": "索菲亚·克洛诺斯", "note": "克洛诺斯计划设计者，给洛娅植入序列99" },
      "father": { "name": "…", "note": "…" },
      "relations": [                  // 其他血缘/关键关系
        { "who": "奈落", "toProtagonist": "兄长", "note": "三百年守门" }
      ]
    },
    "characters": [
      {
        "name": "厄瑞斯·断罪",        // 唯一正式名
        "aliases": ["厄瑞斯"],        // 剧情允许出现的别名（不含错名）
        "sequence": { "number": 9, "title": "审判之眼", "faction": "教会/审判庭" },
        "relationships": [ { "who": "洛娅", "as": "兄长" } ],
        "motivation": "追猎洛娅十年，表面执法、实为确认她/用她体内序列99开门（明知开门会死仍要开）",  // ★ 动机钉死
        "secret": "零九号实验体，洛娅的兄长"
      }
      // …每个反复出现的角色一条
    ],
    "villainPlan": {                  // 反派唯一真实计划
      "who": "教会/伊格纳修斯",
      "truePlan": "…（一个版本，全书不许震荡）",
      "publicCover": "…（对外伪装的说法，可与 truePlan 不同但要标明）"
    },
    "mysteries": [
      { "question": "净化协议的真正目的", "answer": "…", "revealBy": "约第X卷" }
    ],
    "endingDirection": "…（结局走向，供收束参照）"
  },
  "ledger": [                         // 只增不删，永不压缩
    { "chapter": 545, "type": "death", "subject": "塞莉娅", "fact": "被审判庭掳走/身亡（视剧情）", "irreversible": true },
    { "chapter": 258, "type": "item", "subject": "克洛诺斯硬币#2", "fact": "由药师交给洛娅" }
    // 新 NPC 登场、死亡、物品易手、不可逆大事件…
  ]
}
```

**关键不变式**：
- `pinned.characters[].name` 与 `sequence.number` 全表**唯一**（同一角色只有一个名、一个序列号；不同角色可共享序列号=途径类型，但要在 note 标明"同途"）。
- `familyTree` 里每个亲缘位置只有一个名字。
- `ledger` 追加后**永不修改/删除**；滚动世界状态（`world_state.json`）照旧压缩，但它不再是唯一记忆。

---

## 2. 生产者

### 2.1 世界构建师（扩权，前置定稿）
`prompts/agents/worldbuilder.ts` + `useAutoNovel.ts::buildBibleFromSeed`：
- 现有 6 段圣经保留。
- **新增**产出整个 `pinned` 块：家谱、每个主要角色的 name/aliases/sequence/relationships/**motivation**/secret、villainPlan、mysteries、endingDirection。
- 输出仍走 `extractJsonFromText` 宽容解析；失败重试（沿用现有 `buildBibleFromSeed` 重试骨架）。
- 长篇模式下 canon 生成失败 = 停管线（跟 bible 同级关键依赖）。

### 2.2 档案师（扩权，登场即钉）
`useAutoNovel.ts::callArchivist`：
- 现有滚动世界状态更新保留。
- **新增**：识别本章**新确立的 canon 事实**（新命名角色+关键属性、死亡、物品易手、不可逆事件），**追加**进 `ledger[]`（只增不删）。
- 追加走结构化字段（`{chapter,type,subject,fact,irreversible}`），机器可读。

---

## 3. 监制审表（★ 语义守门，开写前）

复用现有 `Auditor_Prime`（监制）角色。**跑在紧凑的 canon 表上，不碰正文，很便宜。**

**触发时机**：① canon 前置生成后；② 评审闸门开启时（用户看之前先审一遍）；③ （可选）ledger 显著增长后复审。

**审什么**（输出结构化问题清单）：
- **内部一致性**：家谱每个亲缘位置是否唯一；`characters[].name`/`sequence.number` 是否有冲突/重复错配；relationships 是否互相打架（A 说 B 是弟弟、B 说 A 是父亲）。
- **动机合理性**：每个角色的 `motivation` 是否自洽、是否与其 `faction`/`relationships`/`villainPlan` 冲突（例：厄瑞斯"暗中保护洛娅" vs 其"极端派要开门"——矛盾要在这里就被抓出来）。
- **反派计划自洽**：`villainPlan.truePlan` 唯一且不与各角色动机打架。

**发现问题怎么办**：监制返回问题清单 → 让世界构建师据清单**修订 canon**（一到两轮），或（评审闸门开启时）呈现给用户改。**开写前把地基修正**，不是写完 800 章再补。

> 与 `canonGuard`（第 5 节）的分工：监制管**语义**（表内部合不合理），canonGuard 管**字面**（正文有没有把表里的名字/序列叫错）。两层不重叠。

---

## 4. 消费者（真正的修复点）

### 4.1 规划层注入
`useAutoNovel.ts::callVolumeArchitect` 与 `callVolumeExpansion`：
- 注入 `pinned`（家谱+角色卡+villainPlan+mysteries）+ `ledger` 里的关键事实（尤其"谁已死"）。
- 硬指令：规划必须与 canon 一致——不许给主角另起母名、不许规划"去找已在台账里标记死亡的角色"（除非显式规划一段合理的复活情节）。
- **这是最高杠杆点：矛盾在规划期就被掐掉。**

### 4.2 写作层注入
`useAutoNovel.ts::callChronicler`（现有已注入 world_state+bible+上一章结尾+创作契约）：
- **新增**注入相关角色卡（钉死的 name/aliases/sequence/relationships/motivation）。
- 硬指令："用这些确切的名字与序列号，禁止另造别名或改序列号。"

---

## 5. 强制执行：机械校正（★ 字面守门，每章后，零 LLM 成本）

新 `src/utils/canonGuard.ts`（纯函数，**必带 vitest**）：

**输入**：一章正文 + `pinned`（角色卡 + 家谱）。
**做什么**：正则检测**高置信错配**并自动字符串替换回 canon 值——
- **关系语境错名**：`(母亲|父亲|妈|爹)` 邻近出现了一个**人名**，但它 ≠ 家谱里该位置的 canon 名 → 替换为 canon 名。
- **角色配错序列号**：某 canon 角色名邻近 `【序列N】`，但 N ≠ 该角色 canon 序列号 → 替换为 canon 号。
- **别名白名单**：只有不在 `aliases` 白名单里的名字才算"错名"。

**安全边界**（避免误伤）：
- 只在**关系/序列强语境**里替换（"XX的母亲""序列N"紧邻角色名），绝不做全局裸替换。
- 有歧义（可能是另一个角色的母亲）时**不改、只记日志**留给后续人工/Phase2。
- 每次替换写一行日志（章号+原文片段+改成什么）。

**返回**：`{ corrected: string, changes: Array<{chapter,before,after,reason}> }`。主管线用 corrected 覆盖该章 content，changes 记入 state.errors/日志。

---

## 6. 可选评审闸门（UX）

- 新增 `AutoPhase = 'awaiting-canon-review'`。
- 起手表单（`AutoNovel.vue`）加开关"写正文前先给我看故事圣经"（默认可关，保一键体验）。
- **开**：canon 前置生成 + 监制审表通过后 → phase 切 `awaiting-canon-review` → UI 展示家谱/角色卡（含动机）/villainPlan/mysteries/endingDirection，**可编辑** → 用户确认 → 写正文。
- **关**：canon 生成 + 监制自动修订后直接开写，保持纯一键。

---

## 6.5 定向章节重生成（★ 用户追加）

**动机**：当前若某章正文 3 次重试全败，管线塞一个"[生成失败]"占位章继续跑；而续跑靠"已写章数"跳过，占位坏章**永远补不回来**，`/auto` 也没有"重跑第 N 章"入口。本条补上这个能力，并与 canon 天然配合。

- **续跑自动补坑**：`runPipeline` 的续跑起点不再简单取 `chapters.length`，而是**先扫描已有章里的占位/失败章**（`content` 为空或 `summary==='[生成失败]'`），优先重生成它们，再接着往后写。
- **定向重生成函数** `regenerateChapter(index)`：对指定章重跑 `callChronicler`，**注入完整 canon（角色卡+家谱+ledger）** + 该章前后邻章上下文 + 该章细纲，用新结果覆盖 `chapters[index]`；长篇模式下随后重跑该章档案师。重生成的章**天生与全书事实一致**。
- **UI 入口**：`/auto` 进度卡/完成卡的章节列表，每章加一个"重写本章"按钮（失败占位章高亮）。走 `regenerateChapter`。
- **安全**：重生成前把原章内容存入 state 的一次性备份字段（可回退）；只覆盖目标章，不动其它。

> 与 §5 canonGuard 关系：canonGuard 是每章写完的字面校正；本条是**事后针对单章的整章重写**，二者互补。

## 7. 这份地基精确修掉的（对四份审计的可追溯）

| 审计发现 | 本地基怎么治 |
|---|---|
| 母亲 13 名 | 家谱钉唯一妈名 + 监制审表 + 规划层注入 + canonGuard 字面校正 |
| 父亲 3 名 / 诺拉爹妈不分 | 家谱钉死 + 监制内部一致性 |
| 序列漂移（厄瑞斯 9/11/13/3、塞莉娅 156/104/47）| 角色卡钉唯一序列 + canonGuard 校正 |
| 奈落关系（弟/伯/哥/父）| 家谱 relationships 钉死 + 监制审 relationships 冲突 |
| 厄瑞斯 4 个互斥动机 / 反派计划震荡 | `motivation` + `villainPlan` 钉死 + 监制审动机合理性 |
| 规划"去找已死的塞莉娅" | ledger 记死亡 + 规划层注入"谁已死" |

**说明**：结局段"死→活→再死"这类**写作期语义矛盾**，本地基只能部分缓解（ledger 把死亡喂给规划层，减少复活规划）；彻底 catch 要靠 **Phase 2 的每章 LLM 语义校验闸**（单独 spec）。

---

## 8. 明确不在本 spec（后续单独出）

- **Phase 2**：每章正文对 canon 的 LLM 语义校验闸（复用 `continuity`/连续性序监角色），catch 复活等写作期矛盾。
- **Phase 3**：动态收束（判断"故事该结了"，治结局假结局套娃 + 循环重讲）。
- **存量补救**：这本 800 章的名字/复活手工或半自动修复。

---

## 9. 文件与测试

**新增**：
- `src/utils/storyCanon.ts` — canon 类型 + `formatCanonForPrompt()` + `appendLedger()` / `mergeCanon()` 纯函数。**带 `storyCanon.spec.ts`**。
- `src/utils/canonGuard.ts` — 机械校正纯函数。**带 `canonGuard.spec.ts`**（关系错名、序列错号、别名白名单、歧义不改、无误伤 各场景）。
- `prompts/agents/canon.ts` — 世界构建师 canon 段 prompt + 监制审表 prompt。

**修改**：
- `prompts/agents/worldbuilder.ts`、`useAutoNovel.ts`（buildBibleFromSeed / callArchivist / callVolumeArchitect / callVolumeExpansion / callChronicler / runPipeline 新 phase + 续跑扫占位章 + `regenerateChapter` 导出）、`AutoNovel.vue`（开关 + 评审 UI + 章节"重写本章"按钮）。

**不单测**（§5.5）：LLM 相关（世界构建师产 canon、监制审表）——靠评审闸门 + 一次 mini 长篇冒烟验证（canon 生成→监制审→注入→写几章→canonGuard 有无触发）。

**硬规矩遵守**：IPC 走 `@/api/ipc`；写盘 `writeSharedFile`；纯函数必带 vitest；主题变量；conventional commit；不 push。
