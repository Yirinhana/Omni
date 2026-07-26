# GOAL.md — NovGen 下一阶段总目标（Codex 直接以此设目标）

> 2026-07-23 定稿。本文件是**唯一入口**：读完它即可开工，不必先读其它文档。
> 细节 spec 只在需要时按指引翻。

## 0. 项目一句话

NovGen（听雪庐）：Windows 桌面应用（Tauri+Vue），主理人"砚秋"是自主 agent，
目标产品形态 = 网文界的 Claude Code/Codex——自主规划、自主写书、指挥子代理。
仓：`E:\Omni-Factory-UI`，分支 `codex/project-health-clean`，版本唯一源 `src-tauri/Cargo.toml`（当前 v0.32.0）。

## 1. 硬规矩（违反即返工）

1. **任何代码修改前后都 git 提交并走 `node scripts/bump-version.mjs <major|minor|patch> "说明"`**
   （语义化版本+自动打 tag vX.Y.Z；不许手改 Cargo.toml 版本号；push 必须用户明说）。
2. 验证基线：`node_modules/.bin/vue-tsc.cmd --noEmit` 零错误 + `node_modules/.bin/vitest.cmd run` 全绿
   （当前 90 文件 930 测试；本机 npm 坏，必须用 node_modules/.bin 直路径）。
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

### G6 项目会话隔离 ✅（已排查，结论归档 07-24；资产层并入 G8，随期2 落地）
排查结论：**对话层隔离已合格**（开新书另开一页、跨书对话不互搬、删除级联已修）；
**资产层单例泄漏**随 G8 期1（按书分文件）+期2（多任务切换）落地。

### G7 会话自动压缩策略 ✅
压缩触发点（配合 contextUsage 指示，接近 80% 时）+ 保留段策略（关键事实+最近 N 条+
工作单状态）已落地；上下文窗口长度按模型动态显示（v4 全系/M3=1M）。

### G7.5 定调追问层（公子 07-23 拍板，优先级同 G5）✅
spec：`docs/superpowers/specs/2026-07-23-tuning-question-chain-spec.md`。
种子→元素提取→五问链式定调（道路/凭啥/卖点具现/叙事策略/世界生态）→定调文档为锚→
圣经与 canon 以其为不可推翻输入。先定调，后长世界——治"填槽式反推剧情薄"的根。
期1+期2 已落；**期3 双轨推导 ✅ v0.27.0**（SK-FORGE 采纳：纵向 Layer 0-3 递进+
横向"依赖/侧面/连带"三追问+底层命题禁止哲学命题式+核心元素移除测试进 checkTuningDoc）。

### G7.6 爽感与节奏引擎（GLM 审查+定调层"情绪与爽点设计"合并项）
章纲加 beatSheet（3-5 beat：情绪+功能+预估字数+爽点类型）；程序校验：beat 字数偏差>50% 红标、
连续 800 字无情绪转折红标、单段设定说明>150 字红标（信息密度闸）、章末无钩（对话/悬念收）红标；
每章爽点配额 2-3 个（信息差反转/实力碾压/社交胜利/情感冲击），写完审计落地数。
进度：期1 beatSheet ✅；**期2 情绪落点核销 ✅ v0.27.0**（Auditor 逐拍核销情绪兑现、
证据必须正文原句、爽点声明/落地数进 emotionAudits 卷报、连续 800 字无情绪转折程序红线、
两个新程序闸 emotionAudit/emotionFlatline 进技能报告；只核销不返工）。
**v44 实弹验收（07-26）：核销覆盖率 93.3%、爽点 declared>0、文风指纹 64 分、分隔符密度 0.0087——四线全过。**
待做：beat 字数偏差校验、信息密度闸、章末钩程序校验、核销不兑现→触发返工（期3）。

### G7.7 canon 拆两层 ✅（期 1 v0.12.0 核心层+暗线层两相生成；期 2 volumeCanon 卷级滚动已落）
coreCanon 一次定死：终局+主角弧+核心伏笔（3-5）+明暗线骨架（≤8K tokens）；
volumeCanon 卷前滚动：本卷角色弧细节/伏笔/暗线事件（每卷 ≤8K）。
总设定师从"一次 32768 定全书"降为"核心+卷级补充"。

### G7.8 拷问瘦身 + 滚动快照 + 文风模式层
拷问默认 2 支（逻辑自洽/读者体验），9 支全量改 step 可选，第二轮仅高危触发；
每 5 章 stateSnapshot 滚动摘要（史官只注入最近 2 快照+3 章详摘），已兑现伏笔出注入侧活跃表；
文风从统计层升模式层：132 万语料程序化提取句式模板 5-10 + 转场模板 3-5 + 情绪词频率表。

### G7.9 技能飞轮（Novel Studio 比对收口：B 的脑子 + A 的脊椎）✅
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
- ✅ 逆向导入（v0.23.0：把已有书拆成 canon 级资产——角色卡/明暗线/伏笔，接拆书官链路）

### G11 OpenWorker 架构采纳（吴恩达 openworker，07-25 修正）✅
误认 openwork 后的修正版（技能包 v0.21.0 已完成且方向兼容，保留）：
- ✅ 技能包格式（v0.21.0）：SKILL.md 风格 frontmatter，import_skill 可吃
- ✅ 期1：定时写作自动化——每晚 N 章/每周一卷/完本自动 push 私库，定时跑批带完整日志
- ✅ 期2：待批准收件箱——完全访问模式下涉及后果的动作（push/删除/覆盖）集中停进收件箱视图
- ✅ 期3：交付件面板——最近完本的书/技能报告/导出件集中可查
- 挂起：25+ 办公连接器、MCP 客户端/暴露、组织权限体系（商业化阶段再议）

### G12 SK-FORGE 方法论采纳（公子 07-25 拍板）✅ v0.27.0
比对 `E:\自我\自我迭代\SK-FORGE.md`（v3.1）后采纳四件+两条：
- ✅ 双轨推导进定调层（并入 G7.5 期3，见上）
- ✅ 核心元素移除测试进 checkTuningDoc（2-4 字滑窗弱匹配，装饰标签判违规）
- ✅ 平台调性硬约束进拷问官第十支（番茄四条：开篇高张力/卖点前三章/每卷 2 爽点/升级线）
- ✅ 指令文件防上轮污染（`src/utils/instructionPollution.ts`：开非 authored 新书清残留前，
  提取旧 canon 专有名词扫 agent_skills.json，命中即提醒）
- ✅ 史官反AI味补两条：禁频率化数字显科学、禁哲学命题式感慨（chronicler prompt）

### G13 SK-FORGE v4.0 采纳（公子 07-26 拍板全做）✅ v0.28.0
比对 `E:\自我\自我迭代\SK-FORGE_v4.0.md`（1277 行）后采纳六件：
- ✅ 创意竞技场（定调之前先发散：5-8 方向→同质淘汰→三强决赛→多维竞争→选定主方向；
  完全访问按推荐自决，其余停靠 awaiting-arena-choice 等公子/砚秋 choose_arena_direction；
  选定方向注入定调 prompt 作方向锚。禁止把第一次想到的答案当全书根基）
- ✅ 故事发动机+10 轮压力测试（canon schema storyEngine：循环结构+四类燃料≥2+
  10 轮压力测试；checkStoryEngine 程序校验疲劳：连续 3 轮只是更强敌人/换地图判违规）
- ✅ 人物发动机八问+无主角测试（角色卡 engine 八问；checkCharacterEngines 校验
  主角卡+前 4 张 major 卡 withoutProtagonist 必填；反派计划非专为针对主角）
- ✅ 少卷大卷+重大状态转换切卷（卷架构师 prompt：卷界=身份/目标/认知/关系/权力/环境
  不可逆变化；60-100万字 3-4卷…220万+ 5-7卷；用户钉卷数以用户为准）
- ✅ 过度设计警报（拷问官第十一支复杂度预算：一设定解释>4系统/万物同源单秘密/硬连线关联/换名不换骨）
- ✅ 独立读者体验支（拷问官第十二支；轻量拷问本就有读者体验支且只喂 canon 不喂审查结论，
  SK-FORGE"试读不被逻辑审查锚定"已满足——实验台试读官同样只读公开正文）
配套修复：v0.27.4 段落文风程序校正（fixParagraphStyle 拆多句号段+破折号限量 2 处，
prompt 规则没有牙齿就学 canonGuard 程序化）。

### G14 相位级跑批与模式切换健壮性（两 bug ✅ v0.31.0；章纲级停靠待做）
- ✅ Bug 1：`awaiting-arena-choice` 漏进 setApprovalMode 的 auto 放行清单，竞技场停靠时
  切完全访问书卡死。已修：放行动作改走 `utils/approvalMode.ts::resolveAutoReleaseAction` 查表。
- ✅ Bug 2：step→auto→step 往返后 volumeReview/chapterReview/reviewCanon 被永久清 false
  不恢复。已修：进 auto 前备份进新字段 `state.stepGates`，切回 step 按备份恢复
  （`planApprovalModeSwitch`，14 测覆盖往返/重复切/经 discuss 中转）。
- 待做：章纲级停靠缺失——章纲展开（expanding-volume）无闸门直接开写，
  "只出章纲不写正文"做不到，需新增章纲级停靠相位。
- 提示（非 bug）：discuss 只锁工具不冻结管线（注释写明的预期），若预期全局冻结需另议。

### G15 agent 体系框架地基（Claude Code 对标体检，07-26）
对标结论：作为写网文的垂直 agent 够用且领域深度超 CC，作为通用 agent 框架不是——
它是专用状态机 + 45 个动词白名单。已修三处地基问题（v0.31.0）：
- ✅ 上下文黑洞：窗口 24 条 / 压缩阈值 60 条 / 每批 30 条三个常数不咬合，
  中间几十条既不进摘要也不进 prompt（长书项目静默吞公子指令）。改 token 制
  `utils/historyWindow.ts`，契约=凡未压进摘要的一律进 prompt。
- ✅ 工具协议保真：`utils/providerHistory.ts` 让 assistant.tool_calls 与 role:"tool"
  成对回灌（此前拍平成【系统观察】，她看不见自己调了什么参数——自旋外挂的根因之一）；
  供应商不支持 tools 时整段历史降级拍平。
- ✅ 主循环规则可测：`utils/agentLoopPolicy.ts` 抽出六条决策规则（26 测固化事故场景），
  行为逐字不变；`runAgentTurn` 的 13 个状态标志此前零测试。
待议（未改行为）：
- 承诺体正则是措辞白名单，"这便一并办妥"这类插字变体抓不到。
- 子代理无工具无循环（单发 prompt），"指挥子代理"愿景尚未兑现。
- `useAgentChat` 是模块级单例，G8 期3 真并发要先能实例化多份。
- 工具是动词而非原语，能力边界=已实现的动词数（对封闭域是正确取舍，但决定了它是产品不是框架）。

### G16 百万字规模化（400 章体检，07-26；A/B/C ✅ v0.32.0）
- ✅ A（硬阻断）：卷展开一次出整卷章纲撞 32768 上限——G13 少卷大卷（3-4 卷 → 每卷
  100-133 章）× G7.6 beatSheet（单章 100→350 token）的乘积回归，v0.5.2 那次 800 章能过
  是因为当年没这些字段。已改分批展开（`utils/volumeExpansionBatch.ts`，单批 ≤25 章，
  按批重试、跨批重排章号、prompt 带区间与承接材料）。
- ✅ B：`resolveVolumeCount` 的 /6 口径与少卷大卷矛盾（400 章算出 67 卷），
  revealBy 被夹到不存在的卷 → 暗线核销静默烂尾。已改按总字数套同一张档位表并取下界。
- ✅ C 一半：`utils/worldStateCap.ts` 给史官注入侧的伏笔/关键物品加确定性上限
  （档案师权威存档不截断）。store 侧滚动摘要仍归 G7.8。
- 待做 D：`auto_novel_state.json` 全量重写（400 章约 3MB+，每章多次 + publishing 镜像
  再抄一份，整本 GB 级写盘 + 主线程 stringify 卡顿）——与既有"状态瘦身"技术债同一件。
- 未验证：以上都只过了类型/单测/构建，**没跑过真机百万字**（真机验证见下）。

### G8 多书并行实施（期1 ✅ 按书分文件 books/<id>/；期2 ✅ v0.26.0 多任务切换+任务面板；期3 待做）
按 `docs/superpowers/specs/2026-07-23-multi-book-parallel-design.md` 三期走：
registry 地基（行为不变、测试平绿是验收线）→ 并行+任务面板 → 砚秋调度。
**期3 是唯一剩的大件**：两条管线真并发+并发闸≤2（当前任务面板支持多书排队/切换，
但同一时刻只有一条管线在跑）。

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
叫停双场景、SK-GRILL 比对合并 spec、明暗线期 3+4、定调追问期 1-3（含双轨推导）、
canon 拆层两期、技能飞轮、G6 会话隔离、G7 会话压缩、G8 期1+期2、G10 四件+逆向导入、
G11 三期、G7.6 期1+期2（beatSheet+情绪落点核销）、G12 SK-FORGE 四件+反AI味两条、
G13 SK-FORGE v4.0 六件（竞技场/双发动机/少卷大卷/复杂度预算/读者体验支）。
