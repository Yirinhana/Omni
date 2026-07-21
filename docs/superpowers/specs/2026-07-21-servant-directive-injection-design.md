# 侍从链路 指令注入设计（观点/修改要求进入重装备写作引擎）

> 日期：2026-07-21
> 状态：设计待评审。背景：轻管线（useAutoNovel）已有观点注入/随时返工；侍从链路（spike DAG）
> 目前没有中途注入通道。本文定三条注入通道、优先级、冲突裁决与砚秋的分诊职责。

## 0. 原则

1. **用户指令 > 章契约 > 砚秋裁决 > 模型自觉**。用户指令是最高优先级输入，但进入引擎
   必须走结构化通道，不许直接改 prompt 文本（防注入漂移）。
2. **注入按 id 记账，按章精确消耗**（轻管线已验证的教训：不许"章末全量清空"，防写作
   中途竞态烧掉观点）。
3. **不打断在途阶段**：在写的阶段跑完，注入在下一个确定性边界生效；要"立刻返工"由
   砚秋显式发起掐章重谋，并告知用户代价（本章已烧 token 作废）。
4. **确定性核验闭环**：用户指令的落实与门禁发现一样进返修合规核验（revision-verification
   必查 USER_DIRECTIVE 类 requiredRevision 是否落实），不是"说了就算"。

## 1. 三条注入通道（按生效层）

### 通道 A：章契约纠偏（下一章/未开写章生效）
- 入口：砚秋 `inject_viewpoint`（沿用轻管线工具语义，scope=global/volume/chapter）。
- 机制：观点进入该书 directives 台账（id/text/scope/createdAt/active）。**谋篇师形成或修订
  ChapterBrief 时**，把 active 且 scope 命中的 directives 渲染进 brief 的【作者指令】块
  （优先级高于客观章纲，低于 locked 事实与泄露禁令——与既有 forbiddenFacts 冲突时，
  确定性拒绝并告知用户，不静默执行）。
- 消耗：chapter 级 directive 在该章 brief 定稿时按 id 熄灭；volume/global 级持续生效
  直到用户撤销（remove_viewpoint）。
- 中途修改：章已 brief 未 draft → 走 brief-revision 重做 brief；章已 draft → 默认顺延到
  下一章，或砚秋发起通道 C 掐章重谋。

### 通道 B：定向返修指令（本章成稿后"这章不对，改这里"）
- 入口：用户对已产出的章提修改意见（三种模糊度：说清怎么改 / 只说"不行" / 只给方向）。
- 机制：砚秋把意见落成一条或多条 **USER_DIRECTIVE 类 requiredRevision**，注入该章的
  下一轮定向返修（复用现有 second-revision/terminal-revision 机器），revision-verification
  必查落实。不会重写全章，只动指令涉及处。
- 冲突：USER_DIRECTIVE 与 locked 事实/泄露禁令冲突 → 确定性拒绝并回报用户（同通道 A）。

### 通道 C：掐章重谋（在写章立刻推倒）
- 入口：用户明确说"这章别这么写了，重来/换方向"。
- 机制：cancel 当前章 DAG（attempt 级取消已有）→ directives 台账更新 → 从谋篇重跑该章。
  已产出的阶段 artifact 保留诊断，不进书库。砚秋发起前向用户说明代价（本章已烧 token）。
- 边界：章已 committed 后不走通道 C，走通道 B 或整章重写。

## 2. 冲突裁决

| 冲突方 | 处理 |
|---|---|
| 用户指令 vs locked 事实/泄露禁令 | 确定性拒绝，告知用户哪条禁令挡了，请其明示解锁（locked 只有用户能解） |
| 用户指令 vs 章契约（mustHappen） | 用户指令改写章契约（记 directive 版本号，指令层优先），但不得改已写章的既定事实，除非显式返工 |
| 用户指令 vs 砚秋既有裁决 | 用户指令进下一轮裁决的强制输入，砚秋不得覆盖，只能建议 |
| 多条用户指令互斥 | 后进优先（按 createdAt），砚秋提示用户确认 |

## 3. 砚秋的分诊职责（她接话时的判断树）

1. 影响范围多大？→ 一句话偏好（"这卷压抑一点"）→ 通道 A volume；下一章具体事 → 通道 A
   chapter；全局设定 → update_canon + 通道 A global。
2. 时间多急？→ 不赶 → 下一章生效；要改刚写的/在写的 → 通道 B（成稿）或通道 C（在写）。
3. 破坏性多大？→ 改未写内容直接做；推翻已写内容先报代价再动。
4. 每一次注入都在她的时间线留工具卡（指令原文、通道、生效章、落实核验结果）。

## 4. 与轻管线的对应（迁移映射）

| 轻管线现有 | 侍从链路对应 |
|---|---|
| inject_viewpoint（chapter/volume/global） | 通道 A：directives 台账 → ChapterBrief【作者指令】 |
| rewrite_chapter（收笔→重写→放行） | 通道 C（在写章）/ 整章重写（已提交章） |
| 插话"这章不行，改一下" | 通道 B：USER_DIRECTIVE requiredRevision |
| update_canon / update_volume_outline | 同语义：改知识包源头，后续章生效 |

## 5. 落地顺序

1. directives 台账 + 谋篇注入（通道 A）—— spike 内先接，固定样书验证"注入→生效→核验"。
2. USER_DIRECTIVE 进返修（通道 B）—— 复用现有返修，改动最小。
3. 掐章重谋（通道 C）—— cancel 已有，补"重谋"编排与代价告知。
4. 全部走通后，侍从链路才具备接替轻管线写正文的条件（配合五章连跑验收 + 人工阅读）。
