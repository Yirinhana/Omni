# GOAL.md — NovGen 下一阶段总目标（Codex 直接以此设目标）

> 2026-07-23 定稿。本文件是**唯一入口**：读完它即可开工，不必先读其它文档。
> 细节 spec 只在需要时按指引翻。

## 0. 项目一句话

NovGen（听雪庐）：Windows 桌面应用（Tauri+Vue），主理人"砚秋"是自主 agent，
目标产品形态 = 网文界的 Claude Code/Codex——自主规划、自主写书、指挥子代理。
仓：`E:\Omni-Factory-UI`，分支 `codex/project-health-clean`，版本唯一源 `src-tauri/Cargo.toml`（当前 v0.8.9）。

## 1. 硬规矩（违反即返工）

1. **任何代码修改前后都 git 提交并走 `node scripts/bump-version.mjs <major|minor|patch> "说明"`**
   （语义化版本+自动打 tag vX.Y.Z；不许手改 Cargo.toml 版本号；push 必须用户明说）。
2. 验证基线：`node_modules/.bin/vue-tsc.cmd --noEmit` 零错误 + `node_modules/.bin/vitest.cmd run` 全绿
   （当前 61 文件 636 测试；本机 npm 坏，必须用 node_modules/.bin 直路径）。
3. **truth 与 mask.readerBlind 永不进史官（写正文模型）上下文**——明暗线红线。
4. 真机验证：前端改动必须 `vite build && cargo build --release` 并重启
   `src-tauri/target/release/novgen.exe`（release 嵌 dist；exe 压缩资产，grep 二进制验不了版本）。
5. commit 消息 conventional 前缀+中文说明，尾行 `Co-Authored-By: Kimi Code <noreply@moonshot.cn>`。

## 2. 目标清单（按实施顺序，做完一项打一项）

### G1 拷问官升级为对抗循环（质量核心）✅ v0.9.0
现状：`grillStoryCanon`/`grillVolumes`（src/composables/useAutoNovel.ts）单次问答+最多一轮修订，
修订稿解析失败就沿用首稿（漏洞留在 canon，真机已发生）。
目标：质疑者→构建者修补→质疑者复核的循环；收敛=质疑者声明"无明显漏洞"或轮尽
（canon≤3 轮、卷纲≤2 轮）；每轮修订说明进日志；轮尽未闭环：step 模式必须停靠让公子定夺，
auto 模式放行但操作日志红标"未闭环高危 N 处"。

### G2 技能效果度量基线（先度量后迭代，防自改失控）✅ v0.9.1
每本真书跑完自动产出 `books/<id>/skill_report.json`：
文风指纹吻合度（句长/段长/对白段占比/分隔符密度，对照 scratchpad/style-corpus-online 实测值）、
程序闸命中统计（遮罩泄露/pace/动机审计/明暗线校验）、拷问发现率与修订闭环率、试读打回率。
完本播报附摘要；同技能连续两本指标恶化→提示"该修技能了"附恶化项。
**只做度量与提示，不做自动改技能**。

### G3 canon 伏笔计划表 ✅ v0.9.2
canon schema 加 `foreshadowPlan: [{ content, plantAt(弧段id), payoffAt(弧段id|"末卷"), servesMystery? }]`；
定稿时批量灌入现有伏笔台账（foreshadow.json open 态）；checkPlotLines 加校验
（plantAt<payoffAt、每条 mystery 至少一条伏笔服务）。

### G4 待决问题出口 ✅ v0.9.3
对抗循环中"需要作者决策"的项收敛为待决问题列表，在 canon/卷纲闸门一次性呈现
（带按钮：按推荐方案采纳/我要改）。判定标准：世界观底层逻辑/核心动机分歧/重大分支/
设定矛盾取舍必须列入；平台调性（感情线节奏/爽虐配比/打脸频率）不列入，构建者按番茄调性自决。

### G5 明暗线期 3 ✅ v0.11.0（v23 验收闭环）
卷间对账加"本卷计划交汇点是否都露头、有无提前揭遮"核销（Auditor，与 endingConditions 同款）；
然后真书实测一本（15 章内），验证 G1-G4 与明暗线全链路，产出阅读稿给公子。

### G5 验收读数（v23 闭环 ✅）
v23（v0.10.24）：15/15 章、3 卷、对比句式 0、对白段 35.3%、台账 11 条、伏笔 14 条。
核销首次实弹：V1/V2 通过（各露头 3 处），V3 抓出 2 处计划交汇点漏埋（D7/D8）——
审计第一次指出真实剧情缺陷而非自身故障。G5 明暗线期 3 宣告闭环。
遗留（归后续）：碎片化和章长硬区间属精修域/beatSheet 域（G7.6）；漏埋交汇点的
返修触发机制（核销发现 missed → 是否自动补写）列入明暗线期 4 候选。

### G6 项目会话隔离（已排查，结论归档 07-24）
排查结论：**对话层隔离已合格**（开新书另开一页、跨书对话不互搬、删除级联已修）；
**资产层是单例泄漏**——右栏资产跟随单例管线的"当前书"，不跟随活跃会话的 bookId，
切回旧书会话时资产显示的是新书的（或反之）。结构解只有一个：G8 每书实例化。
G6 不单独修（任何补丁都是 G8 的子集），**并入 G8 范围**。
公子实测"不同项目会话之间隔离没做好"。排查 chatIndex bookId 归属边界（新书开会话/
切换会话/删除级联遗留）、右栏资产的项目跟随、跨书串扰点。先复现再修。

### G7 会话自动压缩策略（最后做）
压缩触发点（配合 contextUsage 指示，接近 80% 时）+ 保留段策略（关键事实+最近 N 条+
工作单状态）定稿后实施；现有"长观察入档截断/历史两段式压缩"是雏形，在其上收敛。

### G7.5 定调追问层（公子 07-23 拍板，优先级同 G5）
spec：`docs/superpowers/specs/2026-07-23-tuning-question-chain-spec.md`。
种子→元素提取→五问链式定调（道路/凭啥/卖点具现/叙事策略/世界生态）→定调文档为锚→
圣经与 canon 以其为不可推翻输入。先定调，后长世界——治"填槽式反推剧情薄"的根。

### G7.6 爽感与节奏引擎（GLM 审查+定调层"情绪与爽点设计"合并项）
章纲加 beatSheet（3-5 beat：情绪+功能+预估字数+爽点类型）；程序校验：beat 字数偏差>50% 红标、
连续 800 字无情绪转折红标、单段设定说明>150 字红标（信息密度闸）、章末无钩（对话/悬念收）红标；
每章爽点配额 2-3 个（信息差反转/实力碾压/社交胜利/情感冲击），写完审计落地数。

### G7.7 canon 拆两层（期 1 ✅ v0.12.0 核心层+暗线层两相生成；期 2 待做：volumeCanon 卷级滚动）
coreCanon 一次定死：终局+主角弧+核心伏笔（3-5）+明暗线骨架（≤8K tokens）；
volumeCanon 卷前滚动：本卷角色弧细节/伏笔/暗线事件（每卷 ≤8K）。
总设定师从"一次 32768 定全书"降为"核心+卷级补充"。

### G7.8 拷问瘦身 + 滚动快照 + 文风模式层
拷问默认 2 支（逻辑自洽/读者体验），9 支全量改 step 可选，第二轮仅高危触发；
每 5 章 stateSnapshot 滚动摘要（史官只注入最近 2 快照+3 章详摘），已兑现伏笔出注入侧活跃表；
文风从统计层升模式层：132 万语料程序化提取句式模板 5-10 + 转场模板 3-5 + 情绪词频率表。

### G7.9 技能飞轮（Novel Studio 比对收口：B 的脑子 + A 的脊椎）
教训驱动的技能自迭代（批准制）：公子每次找错→提炼泛用规律→技能修订提案
（SK 文件/canon 硬规矩/拷问支/文风块）→公子点头→入库+git 留痕。
跨项目持久（不像 LESSONS 换书清零）；不自动改技能（防自改失控，与 G2 同哲学）。
配套：闸门呈现完整推导链（问题→答案→约束），找错对象是"这一跳"不是结论。

### G8.5 流程定义数据化（挂起，触发再做）
结论（公子 07-24 拍板）：自用阶段不做——只有一条官方流程时，定义+解释器是纯抽象税。
触发条件（任一成立即启动）：① 商业化/开源，用户需要自建工作流（入场券）；
② 公子开始频繁 A/B 流程变体（带/不带定调、闸门组合对照实验），硬编码维护多份不回本。
届时路线：相位序列抽成声明式定义（出厂定义=官方全流程，九刀逻辑零回退）→
开放节点库+插入点（先不给自由连线）→ 可选自由 DAG。多书并行（G8）不依赖此项。

### G10 方法论资产采纳（GitHub 对标收口，07-24）
对标 AI-Novel-Writing-Assistant 与 oh-story-claudecode 后采纳：
- ✅ 精修最小改动预算（已落 v0.18.x 精神同族：能改词不改句/专名不动/禁整段删除，
  精修工厂 prompt 已重写并顺手清除"段落极短"毒行）
- ✅ 拆书官岗位（decomposer：黄金三章诊断/爽点分布图/节奏曲线/可借鉴手法清单）
- ✅ 采风使扫榜模式（榜单综述格式：头部书/题材风向/卖点共性/钩子手法）
- ✅ 方法论知识库（STYLE_METHOD_BLOCK：钩子技法/反转工具箱/情绪弧线/对白分工）
- 待做：写法资产化（特征池提取→启用/停用→绑定到书，并入 G7.9 飞轮范围，不单独立项）
- 待做：逆向导入（把已有书拆成 canon 级资产：角色卡/明暗线/伏笔——供续写与学习，接拆书官链路）

### G11 openwork 架构采纳（能力包化，07-25）
对标 different-ai/openwork（Claude Cowork 开源替代）后采纳三层：
- 期1（做）：NovGen 技能包格式（SKILL.md 风格：frontmatter name/description/version + 正文），
  import_skill 直接吃；借 kb_push 的 GitHub 私库 style/ 目录做技能分发（文风范本/拷问规则/
  方法论库跨机器跨人共享）
- 期2（做）：岗位包化——拷问官/拆书官/精修规则做成可分发技能包
- 期3（挂起，触发再做）：NovGen 管线暴露为 MCP 能力供外部 agent 调用——商业化阶段与 G8.5 同议

### G8 多书并行实施（G1-G7 完成后，且公子已过目设计稿）
按 `docs/superpowers/specs/2026-07-23-multi-book-parallel-design.md` 三期走：
registry 地基（行为不变、测试平绿是验收线）→ 并行+任务面板 → 砚秋调度。

## 3. 完成定义（DoD）

- G1-G5 完成：636+ 测试全绿，真机跑通一本 15 章书（规划过目+正文成稿+技能报告产出），
  版本 ≥ v0.9.0 并打 tag。
- G6/G7 各有复现记录/策略定稿文档与落地提交。
- 每项完成都在 CLAUDE.md 待办划掉对应行。

## 4. 关键路径速查

- 管线：`src/composables/useAutoNovel.ts`（写书管线）、`src/composables/useAgentChat.ts`（砚秋主循环）
- 明暗线：`src/utils/plotLines.ts`（校验+切片+泄露闸）、`src/utils/storyCanon.ts`（canon schema）
- 拷问官：`src/prompts/agents/griller.ts`；动机审计：`src/prompts/agents/motivationAudit.ts`
- 伏笔台账：`foreshadow.json` + `src/utils/` 内 foreshadow 相关
- 详细 spec：`docs/superpowers/specs/2026-07-23-sk-grill-merge-spec.md`（G1-G5 的展开）
- 总规划书：`docs/superpowers/specs/2026-07-22-ming-an-lines-and-workbench-plan.md`
- 上下文指示：`src/utils/contextBudget.ts`（窗口按 concierge 模型动态取：v4 全系/M3=1M）
- CDP 真机驱动脚本参考：`scratchpad/cdp-*.mjs`（Edge/Tauri 调试口 9223）

## 4.5 已评估并否决（别重提）

- **本地模型训练（2026-07-24 公子否决）**：本机 8GB 显存只够 QLoRA 7-9B——文风岗可试
  但边际收益低于现有"指纹+范本"注入，规划/审计岗本地扛不住（推理可靠性要求）。
  结论：不搞。云端当脑、prompt 注入当手的路线不变。若未来换 24GB+ 显卡可重开评估。

## 5. 已闭环（别重做）

明暗线期 1+2（schema/切片/遮罩闸）、路径假释、砚秋沉默三层修复、重复回复停链、
删除级联+归档恢复、完本 push 询问、canon 截断与 JSON 鲁棒、上下文占用指示（按模型 1M）、
叫停双场景、SK-GRILL 比对合并 spec。
