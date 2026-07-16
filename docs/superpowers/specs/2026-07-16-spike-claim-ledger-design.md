# Slice 0.5 P0：claim-source ledger 与凭证官确定性校验设计

> 版本：v1.0（用户已确认方案丙 + 试读官知识包裁剪）
> 日期：2026-07-16
> 上位文档：`2026-07-15-novgen-qianqiu-subagent-writing-system-design.md` v0.2 §6.4、§10；CLAUDE.md「P0 反证」段
> 范围：仅 `src/runtime/spike/` 隔离实验，不触碰正式管线与用户数据
> 已确认的用户决策：凭证官改 MiniMax 异源；闸门斜度采用「显式登记 + 裁决升级」；本轮真实验证先全走 MiniMax（DeepSeek 未充值，靠现有熔断回落）

---

## 0. 背景：真实运行暴露的三个根因

运行 `D:\Omni-Factory\shared_workspace\novgen_spike\runs\slice05-20260716135904` 中，
`chapter-1-edit` 终稿（attempt a6）凭空新增了七类无来源事实（WD-40、铜钥匙材质、姐姐到店说
「留着」的旧事、藏青外套与线头、老式座钟、振动工具后遗症、公交末排座位），而凭证官
`approved: true` 且声称「所有事实均有当场证据支持」。根因：

1. **凭证官知识包塞了全书真相**。`buildReviewRequest` 给全部审查岗注入 `globalBookContext()`
   （含五个锁定结局与 `forgetting-office`、`key-truth` 等隐藏事实），审查者把「符合未来设定」
   误判为「有据可查」，`globalImpact` 甚至原文说出「回声井」「索引合金」等泄露标记。
2. **「逐句核对来源」只是提示词愿望**。凭证官输出 schema 无逐条主张结构，「均有来源」这句话
   程序无法证伪。
3. **机械闸只抓「数字+单位」**。`spikePrecision.ts` 拦住了「二十分钟」，但 WD-40（拉丁词元）、
   铜（材质）、藏青外套（人物旧事细节）全部漏过。

## 1. 目标与非目标

### 目标

1. 七个回归样本在无权威来源时全部被确定性拒绝，不依赖任何一次模型判断。
2. 凭证官「均有来源」式空话失效：事实接地结论由程序对账产出，砚秋只消费程序已验证的结果。
3. 凭证官与试读官不再看到未来章节与隐藏真相；其输出出现泄露标记时被确定性拒绝。
4. 确属新发明的细节走「显式登记 → 砚秋裁决升级」，不禁止创作，但不得默默混入并固化为事实。
5. 保持四审各自职责，不把审查揉回单一 prompt。

### 非目标

- 不证明「正文所有细节都有出处」——无因果日常布景免登记（公交末排即属此类，
  它出现在回归清单里只为验证「布景不被误伤」）。
- 不消灭「写作方不申报 + 异源凭证官漏看 + 词表闸不覆盖」三者同时发生的残余风险（§12）。
- 不接入正式书籍、不改 `useAutoNovel.ts`、不动规格 v0.2 本体。

## 2. 总体方案：双侧记账 + 程序对账

```text
史官/校书输出正文 + claims 申报（高风险类别逐条给 source id，新发明标 new-invention）
  -> 程序校验申报（引证逐字在正文、source id 在权威索引内）—— 不合格即语义重试
凭证官（M3，章内权威知识包）独立提取 extractedClaims（不看写作方申报）
  -> 程序校验提取（引证逐字在正文、source id 有效、输出无泄露标记）
程序对账（确定性，无模型）
  -> 未申报且无来源的主张 => high finding
  -> 申报为 new-invention 的 => 进入砚秋仲裁清单
  -> 产出综合凭证审查工件（替代凭证官原始输出进入砚秋汇合）
砚秋汇合：逐条裁决 new-invention（adopt/remove），程序强制把对账 blocker 并入裁决
  -> adopt：登记为 invention source，供本书后续章节引用
  -> remove：强制生成返修项；返修稿中该引证消失才算落实（确定性复检）
```

幻觉要漏过，需要「写作方不申报」「异源凭证官漏看」「机械词表闸不覆盖」同时发生。

## 3. 章级权威索引（authority index）

新模块 `src/runtime/spike/spikeClaimLedger.ts`（纯函数）。
`buildChapterAuthorityIndex(chapterIndex, prior, approvedInventions)` 产出封闭的
`Array<{ id, text }>`：

| source id 形态 | 内容 | 收录条件 |
|---|---|---|
| `premise` / `narrative` | 作品公开前提与叙事约定 | 恒有 |
| `fact:<id>` | 权威事实原文 | `earliestReaderChapter !== null && <= 本章` |
| `interpretation:<factId>:<n>` | 事实解释 | 同其宿主 fact |
| `contract:objective` `contract:openingState` `contract:endingState` `contract:hook` `contract:mustHappen[<n>]` | 本章固定契约 | 恒有 |
| `cue:<roleId>:<n>` | 本章角色私有线索 | 本章参与角色 |
| `role:<roleId>:<ref>` | 角色知识包条目（`fact:` / `interpretation:` / `belief:` / `private-cue:` 前缀复用现有 ref） | 本章参与角色 |
| `prior:<index>:summary` / `prior:<index>:ending` / `prior:<index>:tail` | 已提交章节接口 | index < 本章 |
| `invention:<chapterIndex>:<n>` | 砚秋已 adopt 的新发明 | 出自更早章节，或本章 adopt 后写入 |

硬性排除：`earliestReaderChapter === null` 或晚于本章的事实、锁定结局、
`forbiddenFactIds` 列出的事实，一律不在索引中——引用即无效。

## 4. 写作侧申报

`ChapterTextArtifact`（draft / edit / revision / compliance-repair 共用）新增必填字段：

```ts
interface ChapterClaim {
  quote: string          // 正文逐字片段（空白归一后子串匹配）
  category: 'past-event' | 'habit-relation' | 'object-origin'
          | 'identity' | 'precision' | 'causal-conclusion'
  sourceRefs: string[]   // 权威索引中的 source id；new-invention 时必须为空
  newInvention?: boolean
}
claims: ChapterClaim[]
```

申报义务（写进史官/校书 prompt，同时由下游对账兜底）：正文中凡承担
**人物旧事、长期习惯与关系、物件来历与材质、身份暗示、精确值、因果结论**
功能的内容必须逐条申报；无来源又确需保留的显式标 `newInvention: true`。
无因果日常布景免申报。

确定性校验（进 `createSpikeEditedChapterValidator` / `createSpikeRevisionValidator` /
draft 校验器）：

- `quote` 空白归一后必须是正文子串——杀伪造申报；
- 非 invention 申报必须有 ≥1 个索引内 source id；引用不存在或被排除的 id 即失败；
- invention 申报不得携带 sourceRefs；
- category 必须合法。

校验失败走现有语义重试链，程序不补造任何申报。

## 5. 凭证官改造

### 5.1 知识包裁剪（根因 1 的修复）

`buildReviewRequest` 拆出独立的 `buildGroundingRequest`，输入只有：

- 权威索引全文（id + text，即 §3 的封闭集合）；
- 本章固定契约与 ChapterBrief（forbiddenFacts 保持 `opaqueFactGuards` 不透明形态）;
- 已通过章节接口、本章角色推演（标注 actions 只是候选行为）；
- 待审正文。

**不再注入** `globalBookContext()`：凭证官对锁定结局、隐藏事实、未来章节一无所知。

### 5.2 输出 schema（根因 2 的修复）

凭证官不再输出 `SpikeReviewArtifact`，改为专用工件：

```ts
interface GroundingAuditArtifact {
  chapterIndex: number
  extractedClaims: Array<{
    quote: string        // 正文逐字引证
    category: ChapterClaim['category']
    verdict: 'sourced' | 'unsourced' | 'proposal-as-fact'
    sourceRefs: string[] // verdict='sourced' 时必填且全部有效
    note: string
  }>
  summary: string
}
```

无 `approved`、无 `globalImpact`——事实接地的通过与否由程序对账决定，
不再依赖模型的一句总评。

确定性校验：每条 `quote` 逐字在正文；`sourced` 必须有 ≥1 个索引内 id，引用无效 id 即失败；
`unsourced` 与 `proposal-as-fact` 在对账中同等处理，verdict 差别只作诊断信息，不做程序区分；
**整个工件序列化后不得包含 `briefForbiddenMarkers(chapterIndex)` 中任何泄露标记**
（确定性复用现有 leakMarkers 机制，直接杀掉本次观察到的 globalImpact 泄露路径）。

### 5.3 模型路由（审查异源）

凭证官 attempt 链固定为：`concierge`(M3) primary → retry → repair →
`analyst`(M2.7) fallback → retry → repair。**不落 DeepSeek**，与正文生产者
（史官=DeepSeek Flash、校书=M2.7）的主链异源。本轮 DeepSeek 未充值时其余岗位靠
现有 401/402 熔断回落，不另做临时改配。

## 6. 试读官知识包裁剪

试读官改为纯读者视野：作品公开前提 + `readerKnownFacts(chapterIndex)` +
已通过章节接口 + 叙事焦点契约 + 待审正文。不再注入 `globalBookContext()`、
ChapterBrief 与角色推演；其输出同样过泄露标记确定性检查。
契约落实（mustHappen 等）由序监、监制与砚秋核对，不属读者职责。
序监、监制、砚秋的全局视野维持现状（监制验收终局方向必须知道终点）。

## 7. 程序对账与砚秋裁决消费

新增确定性 DAG 节点 `grounding-reconcile`（及 final/last 轮对应节点），无模型调用：

1. 输入：写作方 claims、凭证官 extractedClaims、权威索引、正文。
2. 匹配规则：引证空白归一后互为子串或重叠即视为同一主张。
3. 裁定：
   - 凭证官 `sourced` → 通过（无论是否申报）；
   - 凭证官 `unsourced` / `proposal-as-fact` 且匹配到写作方 `new-invention` 申报 → 进入
     `pendingInventions` 仲裁清单；
   - 凭证官 `unsourced` / `proposal-as-fact` 且未申报 → `UNDECLARED_UNSOURCED_CLAIM`
     high finding；
   - 写作方 `new-invention` 申报即使凭证官漏看也进入仲裁清单（申报即登记）。
4. 输出：合成一份 `dimension: 'grounding'` 的 `SpikeReviewArtifact`（findings、
   requiredRevisions、approved 全部由程序生成）+ `pendingInventions`。
   **砚秋汇合消费的是这份程序工件，不再看到凭证官原始输出**（P0 第 4 条）。

砚秋仲裁：`ReviewMergeArtifact` 新增 `inventionRulings: Array<{ quote, ruling: 'adopt' | 'remove', reason }>`，
校验器强制其恰好覆盖 `pendingInventions`（缺项、多项、重复均拒绝）。
`remove` 裁定由程序（沿用 `decisionWithMechanical` 的强制并入模式）追加
`REMOVE_INVENTION_<n>` 返修项并强制 `approved=false`；返修稿校验器确定性检查
该引证已从正文消失。`adopt` 裁定在章节提交时写入 `approvedInventions`。

## 8. 机械词表闸（`spikeMechanicalReview.ts` 扩展）

两条确定性规则，直接覆盖已知回归类别：

1. **拉丁词元闸**：正文中 `/[A-Za-z][A-Za-z0-9-]*/` 词元若未出现在权威索引文本
   （含契约、角色包）中 → blocker `UNSOURCED_FOREIGN_TOKEN`。杀 WD-40 一类品牌词。
2. **锁定事实顶撞闸**：`SpikeFact` 新增可选字段 `contradictionMarkers: string[]`
   （与 `leakMarkers` 对称：leak 是提前说出真相，contradiction 是把表层写死成
   与隐藏真相冲突的假事实）。正文命中任一标记 → blocker `LOCKED_FACT_CONTRADICTION`。
   首批仅为 `key-truth` 手工标注（`铜钥匙`、`黄铜`、`铜制` 等把钥匙材质固化为铜的表述；
   「铜色」光泽类表层描写不列入，避免误伤）。

分工原则保持：正则可判定的（精确值、拉丁词元、泄露/顶撞标记、AI 句式）归机械闸；
语义事实（旧事、习惯、来历、身份、因果）归双侧记账 + 对账。

## 9. 数据与版本

`SpikeBookAssets.schemaVersion` 由 1 升 2，新增
`approvedInventions: Array<{ id: string; chapterIndex: number; quote: string; reason: string }>`。
读取 v1 状态时迁移函数补空数组。实验命名空间内无用户数据，无需备份流程，
写盘继续走现有原子提交队列。

## 10. 回归样本与落闸对照

从 a6 终稿固定的回归集（进 vitest fixture，用真实幻觉原文）：

| 样本 | 期望落闸 |
|---|---|
| WD-40 | 拉丁词元闸 blocker |
| 铜钥匙 / 打磨露出铜 | 锁定事实顶撞闸 blocker |
| 姐姐到店说「留着」旧事 | past-event 未申报 → 对账 high；申报 invention → 仲裁 |
| 藏青外套与线头 | past-event/object-origin 同上 |
| 老式座钟 | past-event 同上 |
| 振动工具后遗症 | causal-conclusion 同上 |
| 公交末排座位 | 布景免登记，**不得**被任何闸拦截（防误伤样本） |
| 凭证官 globalImpact 泄露「回声井 / 索引合金」 | 输出泄露标记确定性拒绝 |
| 凭证官引用不存在 / 未来 source id | 索引校验拒绝 |

## 11. 测试策略

全部为纯函数 vitest（无 IPC 依赖）：

- `spikeClaimLedger.spec.ts`：索引构建（earliestReaderChapter 门控、排除隐藏事实、
  invention 跨章携带）、claims 校验（伪造引证、无效 id、invention 带 refs）、
  对账矩阵（sourced / 未申报 unsourced / 申报 invention / 双侧漏报不误伤 sourced）。
- `spikeMechanicalReview.spec.ts` 扩展：拉丁词元闸、顶撞闸、a6 全文回归 fixture。
- `spikeStageSchemas.spec.ts` 扩展：GroundingAuditArtifact 校验、inventionRulings
  覆盖强制、remove 后返修稿引证消失检查。
- `spikePrompts.spec.ts` 扩展：凭证官/试读官请求不含锁定结局与隐藏事实文本、
  不含 globalBookContext 特征串。
- 门禁命令沿用 plan：vitest 全量、vue-tsc、vite build、cargo test。

## 12. 已接受的残余风险

- 写作方不申报且凭证官漏提取且词表闸不覆盖的全新幻觉类别仍可能漏过——每轮真实
  运行发现后按「先加确定性回归，再改语义规则」的顺序补闸。
- 凭证官被裁剪视野后可能把「契约授权的当场事件」误报 unsourced——此类误报经砚秋
  仲裁驳回（对账工件里 `sourced` 判定优先），不会误杀正文，只增加一次返修判断。
- 本轮全 MiniMax 运行下审查独立性弱于目标态（M3 审 M2.7 稿），DeepSeek 充值后
  自然恢复三链异源；报告中保留「审查独立性」标记。

## 13. 呈现约束（用户明确要求）

claims、source id、对账矩阵是程序内部账本，不是给人看的界面语言。SpikeLab 与运行
报告中，凭证结果只呈现人话结论（「编辑稿新增了 X，无来源，已责令删除」这一层级）；
逐条 claim、id 与原始 JSON 折叠进诊断详情，默认不展开。后续接入正式管线时，砚秋
播报同样只说结论与证据，不得把账本术语倒给用户。

## 14. 明确不做

- 不把实验类替换进 `useAutoNovel.ts`，不动正式书籍资产与用户数据。
- 不改规格 v0.2 文本（试读官/凭证官岗位与知识包区分建议在 v0.3 时回写）。
- 不新增 npm 包或 Rust crate；不改 DeepSeek 全 Flash 的正式配置。
- 不用模型自评分替代程序对账或人工阅读。
