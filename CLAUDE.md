# CLAUDE.md — NovGen 项目 Claude Code 记忆

这个文件面向未来的 Claude Code 会话（也包括我自己继续跑这个项目时）。
读完你应该在 5 分钟内知道：这个 app 是什么、代码住在哪里、按什么规矩改、
下一步能干什么。**不看完不要动大改。**

---

## 0. 使命简报（新会话第一屏读这个）

> **⚡ 开工唯一入口：`GOAL.md`（2026-07-28 更新）**——目标清单 G1-G8、硬规矩、
> 验证基线、关键路径和最新审计待修项全在里面。Codex/agent 设目标直接引用该文件。

### ⚡ 2026-07-28 Codex → Claude 交接（当前 v0.55.0，基线提交 `61d1520`）

- **先做 `GOAL.md` §1.1 的审计待修清单**。这是对当前源码的静态审查，不是对下面旧版本
  历史记录的复述；P1 顺序已经按用户损失排序，不要被本文件后面的旧“下一步”带偏。
- 已确认的首要风险：设置页误删 MiniMax/DeepSeek 凭据；`ask` 权限确认重复进入权限判断而
  永远不能真正放行；归档书会话的重写/记忆/子代理仍可能作用到当前聚焦书；双书并发下
  `library_index.json`、`foreshadow.json`、技能报告索引仍有无锁读改写覆盖窗口。
- 质量链首要风险：正文审计失败会以空问题进入候选评分，高危一致性问题只红标仍放行；
  番外虽然已经显示高危/未核验读数，但发现问题后仍无返工或落盘阻断，且索引失败会留下
  无法从界面找回的孤儿文件。
- 本轮只改交接文档，没有改业务代码、没有构建或真机验证。修复后必须按 `GOAL.md` 的逐项
  验收标准补测试，并完成类型、全量测试、生产构建与受影响场景真机验证。
- **下面从“2026-07-23 Codex 交接”开始的版本号和下一步均为历史记录**，仅用于追溯；
  当前版本唯一源仍是 `src-tauri/Cargo.toml`。

#### ⚡ 2026-07-28 晚 Claude 回执（接上面这份审计）

**§1.1 的 P1 五条已全部修完**（别重做）：

| 项 | 提交 | 一句话 |
|---|---|---|
| P1-1 设置页误删凭据 | `1621685` | 保存只写不删；删除做成独立按钮＋确认 |
| P1-2 ask 确认不生效 | `d589daf` | 确认只旁路本次；ask/deny 标「止」不再显示「妥」 |
| P1-3 归档会话越权 | `07cc01d` | 执行层白名单闸（顺带修了 P2 的工具状态源） |
| P1-4 共享文件覆盖 | `315f587` | `withSharedFileLock` 按**文件**串行，五处共用 |
| P1-5 审计假通过 | `4e94e91` | 择优改字典序；一致性高危抛出触发整章重写 |

**P2 也修完四条**：工具状态源（`07cc01d`）｜SSRF 失败开放与 DNS rebinding（`42c7b9f`）｜
FactoryConfig TS/Rust schema 补齐＋往返测试（`5db4327`）｜番外字数硬闸与孤儿可恢复
（`e243648`，含新增 Rust 命令 `list_shared_files`）。
**P3 三条全修**（`f404807`）：并发闸引用计数、系统关闭也收笔落盘（含 5 秒超时）、旧文档标历史。

**仍未做的只有三件**（别再从头翻审计清单找）：
1. **跨章/全局一致性复核** —— 与 G17-D 前三条是同一件事，并入 G17-D 一次做到位，
   **不在 P2 里单做**（见 GOAL.md 的「G17 排序决议」）。
2. **秘密存储迁移** —— 角色级 API Key 与 SiliconFlow Key 仍是明文。涉及迁移与兼容
   （现有配置已存明文；迁移要可重复、失败时不能把用户锁在门外），单列一条。
3. **番外高危返工回路** —— 已能区分 verified/unverified 并在面板显示，但抓到高危仍只标红。

**所有真机黑盒验证仍欠着**（exe 被 60 章长篇占用）。未实测的一律没写「已通过」。

**这一轮修的五条 P1 有个共同形状，值得记住**：它们全是「系统骗过了自己」——
注释把"输入框没填"和"用户想删"当成一件事、工具卡硬编码 `ok` 让没办的事显示成办了、
提示词声称只读而执行层没闸、按书隔离挡不住共享文件、审计 degraded 当成零问题。
**没有一条是"功能没写"，全是"写了但不作数"。** 与哑闸（章末钩闸 15/15 全触发、
plotLine 闸恒为 0）同一个病根：**能骗过自己的机制，比没有机制更危险。**

### ⚡ 2026-07-23 Codex 交接：G1-G4 已落地（当前 v0.9.2，G4 发布目标 v0.9.3）（历史存档，非权威入口）

- **G1 已完成**：`src/utils/grillLoop.ts` 是通用的“质疑者 → 构建者修补 → 质疑者复核”驱动。
  canon 最多 3 轮质疑/2 轮修订，卷纲最多 2 轮质疑/1 轮修订；干净才声明闭环。
- **失败不再冒充通过**：拷问调用失败或 JSON 无法验证时保持原稿并重试；连续失败、构建修订失败、
  轮尽仍有高危都会形成持久化高危项，不再返回空数组假装零问题。
- **卷纲双闸合并**：`checkVolumeGuardrails` 的确定性违规与模型发现进入同一修订轮，修订稿仍执行
  `assertOutlineCoverage`。既有 darkLine mask、`truth`/`mask.readerBlind` 与史官隔离没有改动。
- **模式语义**：step/discuss 仍在 canon/卷纲闸硬停靠；auto 可按约继续，但
  `auto_novel_state.json.grillReports`、主界面红色横幅、操作日志和砚秋里程碑会持续标明
  “未闭环高危 N 处”。每轮完整修订说明也随报告持久化。
- **兼容与界面**：旧存档无 `grillReports` 时自动补 `{}`；`AgentStudio.vue` 与旧 `AutoNovel.vue`
  都能显示风险，砚秋会说明闭环轮数或失败原因。
- **发布纪律修复**：`scripts/bump-version.mjs` 现在随 Cargo.toml 同步派生的 Cargo.lock，使用参数化
  git 调用，并自动写入 `Co-Authored-By: Kimi Code <noreply@moonshot.cn>` trailer，避免发布后脏树。
- **G2 已完成**：每本正常完结的书都会生成 `books/<bookId>/skill_report.json`，并维护
  `books/skill_report_index.json`。报告包括主人语料口径的句长/段长/对白段/分隔符文风指纹、
  遮罩泄露/章节节奏/人物动机/明暗线程序闸统计、拷问首轮发现与逐轮观察及修订闭环、试读打回率。
- **不伪造缺失数据**：正式管线当前没有可计数的试读打回事件，报告明确写 `not-collected` 与
  `rejectionRate: null`，绝不冒充 0%。程序闸失败只降低测量覆盖率，不算内容通过；拷问闭环率以
  首轮问题为分母，不把同一问题跨轮重复出现算成多次修复。
- **趋势只报警、不自改**：同一指标连续两本恶化时提示“该修技能了”；只记录书级分数与报告路径，
  不自动修改技能。损坏或无法读取的趋势索引会保留原文件并跳过写入，不会静默重建覆盖。
- **完本播报不抢跑**：报告先落盘、归档尝试完成后才切 `completed`；砚秋会区分归档成功与失败，
  不再在归档尚未完成时声称“已归档”。`truth` 与 `mask.readerBlind` 仍未进入史官或技能报告。
- **G3 canon 伏笔计划已完成**：`StoryCanon.foreshadowPlan` 明确记录表层线索、埋设弧段、兑现弧段
  （或末卷）与服务谜题；总设定师和拷问官提示词同步要求每条 mystery 有线索、埋设严格早于兑现。
  `checkPlotLines` 会确定性检查空内容、无效弧段、时序倒置、谜题漏服/错引及隐藏知识直泄。
- **计划台账不是提前剧透**：canon 定稿/续跑/人工修改后，安全计划幂等同步到当前书
  `foreshadow.json`。未到 `plantAt` 的计划保持 open 但 `plantedChapter=0`，不进入史官；到段才记
  实际章号并注入“本段埋设”，到 `payoffAt`/末卷则置顶提示兑现。canon 删除尚未埋设项可撤销；
  已埋设或已终态项保留为叙事债务/历史，不会因改规划而无声消失；手工同文条目优先、不重复造账。
- **明暗线红线有程序兜底**：伏笔 content 若直接包含完整 `mystery.answer`、`darkLine.truth` 或
  `mask.readerBlind`，会记录高危并在写入台账前过滤，史官拿不到；极短隐藏值完全相同也会拦截。
  这只做确定性直泄兜底，语义变体仍交由拷问官，G5 真书实测继续验证。
- **G3 验证证据**：`vue-tsc --noEmit` 零错误；63 个测试文件/663 项 Vitest 全绿（新增计划校验、
  幂等同步、删表/保债、按段激活、未来隐藏、兑现标签和泄露过滤）；Vite production 与
  `cargo build --release` 通过；当前源码 EXE 已启动并保持运行。首轮类型检查曾发现史官误用
  `runPipeline` 局部定位器，已抽成共享纯函数修复，复检通过。
- **G4 待决问题出口已完成**：拷问官输出可带 `authorDecisions`，但程序只接收世界底层逻辑、
  角色核心动机、剧情重大分支、设定矛盾取舍四类；平台/市场/番茄、感情线节奏、爽虐、打脸频率、
  钩子与留存词命中时确定性过滤，不能把构建者该自决的调性问题甩给公子。
- **不是空按钮**：每项必须有 2-3 个互斥方案、真实代价、当前工件已采用的暂定推荐和顾问理由。
  canon/卷纲闸门一次性呈现全部问题；“采纳推荐并继续”确认当前稿，“我要改”后只有检测到对应
  canon/卷纲指纹真的变化，“按我的版本继续”才放行。修订后复核失败不会沿用旧稿待决项。
- **所有放行入口共用一把锁**：自然语言“可以”、`approve_canon`、`advance_pipeline`、评审按钮和
  底层 `resume/approveCanon` 都检查待决状态，不能换入口绕过。完全访问下由构建者当前选择与
  拷问顾问共同落定暂定推荐，写入 `decisionResolution=auto-recommended` 留痕，不停车反问。
  待决记录只进 `auto_novel_state.json.grillReports` 与砚秋会话，不进史官正文上下文。
- **G4 验证证据**：`vue-tsc --noEmit` 零错误；64 个测试文件/670 项 Vitest 全绿；Vite production
  与 `cargo build --release` 通过，当前源码 EXE 已启动。规则层覆盖类别白名单、平台过滤、结构校验、
  稳定 ID、指纹验真、最新有效轮替换旧问题及修订后复核失败清旧问题；真实模型能否稳定产出
  `authorDecisions` 留到 G5 的 15 章真书实测验证，不提前宣称。
- **下一步**：按 `GOAL.md` 做 G5 明暗线期 3（卷间交汇点核销 + 15 章真书实测）；G1-G4 不要重写。G2 的 OpenCode 免费模型只读复核
  在 3 分钟无输出后超时，不能记作通过；本地类型、全量测试、构建和真机验证均已完成。
  `scratchpad/` 的未跟踪实验资产是既有用户/Claude 文件，本轮保持原样，勿清理或纳入提交。

### ⚡ 2026-07-22 状态定论（覆盖 07-21"待办"中已过时的项）（历史存档，非权威入口）

**文风指纹全量化 + 三层反推全模式强制 + 史官视角限知，均已真机验证**（git fa293ad / e3be388 / 344d292）：

- **全量文论语料**：CDP 接管番茄作家后台（Edge 调试实例 + 页面内签名 API），抓全用户本人两书
  《冥渊幽舫》239 章/62.6 万字 +《怎么是只蟑螂》252 章/69.1 万字（无断档，抓取字数与后台吻合）。
  语料在 `scratchpad/style-corpus-online/`，指纹由 `scratchpad/style_profile.py` 实测：
  句长中位 22-23 字、≤15字短句约四成、>40字白话长句约两成（"短句为王"是误读）、
  段长中位 34-36 字、>100字长段 0.1%、对白段 23-32%、章首 85% 叙述开场、章尾对话/悬念收。
  注入：styleExemplar 指纹块+七类范本（专名泄漏闸扩至两书）、chronicler 主人文风块按指纹校准、
  试读官三条定量红线。画像文档 `docs/superpowers/specs/2026-07-17-fanqie-style-profile.md` §〇。
- **三层反推+节奏带全模式强制**：`LONG_FORM_THRESHOLD=0`，任何章数的书都走
  canon 终局反推（endingPlan/角色 want-need-fear-arc）→ 卷（arcState/pace/irreversible/hiddenBeat）
  → 章（conflictSides/pace）。短篇 acts 路径不再被选中。canon pacingCurve 明确按卷分段。
- **真机实测基线**：33 章/5 卷/94 分钟完本——卷四件套全齐、弧相叠成立、章纲冲突卡 33/33、
  pace 分布 fast16/slow13/breath4、>100字段 0、"不是…而是" 0。全文在
  `novgen_spike/longform-test-v2-chapters.txt`。
- **史官视角限知**：写正文不再注入【反派真实计划】（formatCardsForPrompt 加
  includeVillainPlan 开关，规划侧保留）——全局视角的结构性泄漏源已堵。
  chronicler 另增两条铁律：文中文档时间胶囊（书写时点可知性，"老爹日志写夹层没开"类逻辑事故
  点名禁止）；独立分隔符行每章最多 1 处只用于视角切换（用户语料实测 0.13%，生成稿曾 0.55%）。
- **拷问官（grill-me 改编，已由 07-23 G1 覆盖）**：canon 最多 3 轮、卷纲最多 2 轮对抗复核；
  修订说明与未闭环风险持久化，卷纲程序护栏并入同一循环。实现见 `src/utils/grillLoop.ts`。
- **对账升级**：终局条件精确核销（endingConditions 状态 + 卷收尾 Auditor 核销，替代章数近似）；
  auto 模式卷末对账不再空转（卷推进即推完整卷报）；章 pace 落地校验（chapterPaceCheck 纯函数）。
- **权限继承 bug 已修**：开新书不再把 approvalMode 重置回 step（此前 auto 模式仍停驾驶闸干等，
  是"要调两次工具才能继续"的同族根因）；auto 模式驾驶闸不停车，产物由里程碑 watcher 播报。
- **644 测试全绿**（2026-07-23 G1 后）。CDP 抓取脚本：`scratchpad/cdp_scrape_list.py` / `cdp_scrape_content.py`。
- **构建教训（重要）**：release exe 在编译期把 `dist/` 嵌进二进制——前端改动只 `vite build`
  不进应用，必须 `cargo build --release` 重出 `novgen.exe` 才生效（本轮实测翻车：拿旧 exe 验新代码，
  阈值/补丁全部没跑在真机上）。dist 时间戳不能作为应用版本证据。exe 内嵌资产是压缩的，
  grep 二进制查不到中文串，**不能用来验版本**；验版本用行为或构建时间。
- **砚秋"不理人"三层根因（已修，真机验证）**：①种子兜底从旧聊天记录合成种子劫持每条发言
  （修：意图必须出自公子本条原话）；②仪式性过滤误伤纯问答（修：只许"办了事"的轮次过滤）；
  ③分支 B 短回复被"工具前缀/仪式腔"压掉不进历史→旧指令在她上下文永远"未应答"→每句话
  重复执行 set_seed（修：原话一律上屏）。教训：**她的回复必须进历史，否则历史毒化会让她
  对每条新消息重复执行旧指令**。另：concierge 实际模型以 shared_workspace/factory_config.json
  为准（覆盖 repo 根配置），排查先读运行态配置。
- **明暗线剧情架构（期 1+期 2 已落地，规划书 2026-07-22-ming-an-lines-and-workbench-plan.md）**：
  canon 可产明线书（brightLine 弧段链：goal/actions/result/四维 stateDelta/readerEvents）与
  暗线书（darkLine 事件：surface/truth/交汇点/mask 遮罩/revealBy/servesCondition）；
  卷纲按弧段划界（segments 必填）；章级 darkSlice 程序切片注入史官（**truth 与
  mask.readerBlind 永不进史官上下文——红线**）；遮罩泄露闸进章完成钩子。期 3 待做：
  卷间对账交汇点核销 + 真书实测。
- **路径假释**：卷弧状态是"当前最佳猜测"不是铁律，卷间对账可经 update_volume_outline 改道，
  留痕 arcRevisions 台账；rewriteVolume 三层字段指令没点到的原样保留。
- **G5 明暗线期 3 已闭环（2026-07-24，v23 验收）**：15/15 章、三卷核销首次实弹
  （V1/V2 过、V3 抓出 2 处暗线漏埋——审计第一次指出真实剧情缺陷）。
  明暗线期 4 候选：核销 missed → 自动补写触发机制。
- **GitHub 对标采纳（07-24，v0.19.0）**：精修最小改动预算/拆书官 decomposer/
  采风扫榜模式/方法论知识库（钩子/反转/情绪弧/对白分工）——对标 AI-Novel-Writing-Assistant
  与 oh-story-claudecode；写法资产化并入 G7.9，逆向导入接拆书官链路（GOAL G10）。
- **v0.28.0（2026-07-26，G13 SK-FORGE v4.0 六件）**：
  ① 创意竞技场（定调之前先发散：buildArena 5-8 方向→同质淘汰→三强决赛，完全访问按推荐自决，
  其余停靠 awaiting-arena-choice 等 choose_arena_direction 工具；选定方向注入定调 prompt 作方向锚；
  新相位 building-arena/awaiting-arena-choice，state.arena 持久化）；
  ② 故事发动机 storyEngine（canon schema：循环+四类燃料≥2+10 轮压力测试，checkStoryEngine 校验疲劳）；
  ③ 人物发动机八问（CanonCard.engine，含无主角测试 withoutProtagonist，checkCharacterEngines 校验）；
  ④ 少卷大卷切卷准则（longform 卷架构师：卷界=重大不可逆状态转换，60-100万字 3-4 卷起）；
  ⑤ 拷问官第十一支复杂度预算（万物同源单秘密判高危/一设定解释>4系统/换名不换骨）；
  ⑥ 拷问官第十二支独立读者体验（轻量拷问本有读者体验支且只喂 canon——SK-FORGE"试读不被锚定"已满足）。
  新文件：`src/prompts/agents/arena.ts`、`src/utils/arena.ts`（+spec）；
  校验在 `src/utils/plotLines.ts`（checkStoryEngine/checkCharacterEngines，13 新测）。
  另：v0.27.3 情绪核销证据文字骨架匹配（v39 读数 13/15 失败修复）；
  v0.27.4 段落文风程序校正 fixParagraphStyle（拆多句号叙述段+破折号限量 2 处，
  对白行/嵌引语行不拆；prompt 规则没牙齿就学 canonGuard 程序化）。
- **v42 验收读数（2026-07-26 完本，v0.28.2，15/15 章 37896 字《以命铸装》）**：
  G13 全链路实弹通过——竞技场自动选向→定调咬死方向锚→canon 瘦身过关（storyEngine 落暗线层）→
  卷末明暗线核销 2/2+8/8→完本归档。对比 v39：动机审计 100 分（失败 2/15，覆盖率 62.5%→86.7%）、
  拷问闭环 0%→42.9%、plotLine 违规 12→2、文风 28.8→36.2。
  **遗留红旗**：① emotionAudit 10/15 失败（本轮旧构建，v0.28.3-0.28.5 证据骨架/剥斜杠/上限 120
  下一轮生效）；② emotionAudits 全部 declared=0——beatSheet 的 satisfactionType 在章纲层就没填，
  爽点配额机制是空转（待修：章纲展开 prompt 要求每章标 2-3 个爽点拍）；
  ③ 分隔符密度 0.0328 反升——返工稿绕过 fixParagraphStyle（v0.28.6 已修）；
  ④ 文风指纹仍 36.2 分（句长中位 7/段长 16，离指纹 22/34 远——归 G7.8 文风模式层）。
  沿途修复：v0.28.1 canon 括号配平、v0.28.2 核心层瘦身防截断、v0.28.3 证据骨架统一、
  v0.28.4 剥斜杠、v0.28.5 证据上限 120、v0.28.6 返工稿补校正。
- **v44 验收读数（2026-07-26 完本，v0.29.3，15/15 章《废土呼吸者》）——四线全过**：
  emotionAudit 覆盖率 93.3%（1/15 失败，三级证据匹配生效）｜爽点 declared>0（14 条核销记录，
  回填生效，多数 1:1 落地）｜文风指纹 64 分（v42 36.2→v43 34.2→v44 64：对白段占比 43%→31.7% 满分、
  分隔符密度 0.0087 进容差、句长中位 7→11、段长 19→21）｜分隔符密度 0.0087 ≤0.013。
  模式层（v0.29.0 语料 DNA）+ 分隔符行限量（v0.29.2）是本轮拉升主力。
  脚本验收 JSON 里仍有未过项（与目标四线无关，记入后续）：章长硬区间个别章超标、
  明暗线核销台账结构性细节、种子硬约束逐字保留校验——归 G7.6 期3/明暗线期 4 候选。
- **v46 验收读数（2026-07-26 晚完本，运行 exe 为 v0.30.1，15/15 章 42680 字《废土至强》）**：
  交接三问答了两问。① **逗号结尾段 0 处**（v44 基线 13）——v0.29.4 句尾破折号→省略号确认生效；
  ② **情绪核销覆盖率 100%**（15/15 章有记录，declared 14 / delivered 13；v44 为 93.3%）；
  ③ **校雠官命中率/误报率答不了**——21 次检查里 7 次失败（覆盖率仅 66.7%，consistencyAuditClean 21.4），
  且 **consistencyAudits 根本没落进 state**（只有技能报告里的聚合数字），无法把 finding 与正文配对判误报；
  v0.30.2 的"失败原文落盘"也没产物，因为这轮跑的是 v0.30.1 的 exe。
  **要判校雠官误报率，得先把逐章审计结果像 emotionAudits/volumePlotLineAudits 那样持久化进 state。**
  文风指纹 **76.5**（v42 36.2 → v44 64 → v46 76.5，历史最好；对白段 25.3% 满分、
  分隔符密度 0.0061 在容差内、句长中位 15 仍离目标 22-23 有距离）。
  **新红旗**：① **拷问闭环率 15.4%**（v42 是 42.9%）——根因 `grillReports.canon.stopReason=repair-failed`，
  13 个首轮发现里 11 个未闭环，是修订调用本身失败，不是度量口径问题；
  ② **plotLineClean = 0**（1 次检查 1 次触发 1 项违规）。
  **教训（脚本层）**：CDP 盯盘脚本 21:15 就死了，但管线在 app 里跑完了整本书——
  **日志停更 ≠ 书死了**，判断前先读 `books/<id>/auto_novel_state.json` 的 phase。
  另：`Get-Process novgen | Select-Object StartTime` 遇权限异常配 `-ErrorAction SilentlyContinue`
  会把整行静默丢掉，看起来像进程没了——别拿它当"exe 已退出"的证据。
- **联网链路一个真实可用性 bug（v46 冒烟发现，未修）**：`web_fetch` 失败后，
  下一轮的 `externalPolicy.allowedFetchUrls` 是从**上一条观察**里抽 URL 的，
  而失败的 fetch 观察里没有 URL → 允许清单变空 → 她想改读搜索结果第 2、3 篇会被
  "外部不可信内容无权发起该操作"拦下。搜索结果的 URL 白名单应当在整条外部链里保持，
  而不是每轮被最新观察覆盖（`useAgentChat.ts` 的 followUp 分支）。
- **⚡ v48 验收读数（2026-07-27 凌晨完本，运行 exe v0.35.1，15/15 章 34619 字）——通宵批次的实弹证据**：
  | 指标 | v46（v0.30.1） | v48（v0.35.1） |
  |---|---|---|
  | 拷问 repairs | **0** | **3** |
  | 拷问 closureRate | 15.4% | **25.0%** |
  | canon stopReason | repair-failed | max-rounds |
  | 卷纲 scope | — | **clean**（repairs=1，[3,0,0]） |
  | 校雠官失败率 | 7/21（33%） | **3/22（14%）** |
  | consistencyAuditClean | 21.4 | **36.8** |
  | consistencyAudits 逐章留档 | 无 | **15/15** |
  | motivationAuditClean | 81.3 | **93.3** |
  | emotionAuditClean | 93.3 | **100** |
  | chapterPaceClean | 80 | **86.7** |
  | plotLineClean | 0 | **0（未改善）** |
  | 文风指纹 | 76.5 | 72.8（本轮 exe 不含 v0.41.0 文风层） |
  | 逗号结尾段 | 0 | 0 |
  **① 拷问修订路径终于真的跑起来了**（repairs 0→3）——v0.33.1 的预算/重试 + v0.35.0 的定点修订生效。
  **② 校雠官抓的是真矛盾不是误报**（这回答了挂了一天的问题）：留档里的例子极具体——
  「老莫声称撕下的那页纸已烧毁，后文却自述将其藏在档案室深处，两处均为老莫本人话语」、
  「通讯器先说关掉塞口袋，后文又掏出查看屏幕」、「先知预言七天，灰烬后又说三天」。
  返工成功清零 4 章（reworked），仍未清 3 章（unresolved），降级 3 章（degraded）。
  **③ v48 暴露两个新真 bug，当轮已修**：
  · `findingsByRound=[13, 8, 12]`——第二轮修订把问题从 8 改成 12，循环却照单全收沿用最糟那稿。
    已修（v0.44.0）：循环记住迄今最干净的一稿，末轮交回它；持平沿用较新稿，只有变糟才回退。
  · **plotLineClean 长期为 0 的根因找到了**：直接跑 checkPlotLines 看到 10 项违规全是
    「明线段四维无实质变化」——十段 stateDelta 全是 {}。顺藤摸到 canon 核心层 prompt 的
    JSON 范例写着 `"stateDelta": { "地位": "", "关系": "", "能力": "", "真相": "" }`——
    **范例本身就是全空的，模型忠实照抄**（同一文件另一处写描述性占位，那边就填得出来）。
    已修（v0.44.0）：范例改描述性占位 + 硬规矩点明"至少一维必须写实，空串只是占位不是让你照抄"。
  · 连带修掉我自己引入的疏漏：`repairCanonByPatch` 的切片只喂了 id/goal/result，
    模型被要求"补上四维变化"时根本看不到该字段存在。**原则：切片必须包含校验器会检查的每一个字段**。
  **④ 仍未验证**：v0.36.0-v0.44.0（章纲停靠/滚动快照/章级三闸/多平台导出/文风模式层/
    子代理只读工具/最优稿回退/stateDelta 根因）都在 v48 之后才编进 exe，需下一轮真书验。
- **⚡ 交接给 Codex（2026-07-26 晚，Kimi 额度尽）**：
  **正在跑**：v45 验证轮（后台任务 bash-k87jkd0q，工作区 `D:/Omni-Factory/novgen-g5-test-workspace-v45`，
  日志 `scratchpad/g5-test-v45.log`，巡检闹钟 id `7ac36ec1` 每 12 分钟——CronList 可见）。
  v45 验收三件事：① 校雠官（v0.30.0 新闸 consistencyAudit）抓矛盾的命中率/误报率；
  ② 逗号结尾段是否绝迹（v0.29.4：句尾——应换成省略号；扫阅读稿正则 `，$` 计数，v44 是 13 处）；
  ③ 情绪核销覆盖率保持 ≥80%（v44 是 93.3%）。
  **v45 完本后动作**：读 `books/<id>/skill_report.json`（含新闸 consistencyAuditClean）→
  扫阅读稿逗号结尾段 → 读数归档进本节 → 达标则本批闭环，不达标继续修。
  **最近三个版本**：v0.29.4 句尾破折号→省略号（公子实测 v44 十三处逗号结尾段）；
  v0.30.0 章级一致性审计（校雠官：物件状态/性质/时间线/已知信息/断档复读五类，
  两句正文原句作证走 evidenceMatch 骨架三级，高危带证返工一次不杀书）；
  此前 v44 四线全过（风格 64/核销 93.3%/declared>0/分隔符 0.0087，读数见下文）。
  **下一步优先级**：v45/v46 验证（校雠官实弹中：已抓到时间线矛盾并走完全流程）→
  **G14 相位级跑批与模式切换**（公子 07-26 排查，两真 bug 待修：
  ① awaiting-arena-choice 漏进 setApprovalMode auto 放行清单，竞技场停靠时切完全访问书卡死；
  ② step→auto→step 往返后 volumeReview/chapterReview/reviewCanon 被永久清 false 不恢复；
  另有章纲级停靠缺失——"只写章纲不写正文"做不到，只写大纲可靠 step 停靠模拟）→
  G7.6 期3（核销不兑现→触发返工/beat 字数偏差/信息密度闸/章末钩校验）
  → G8 期3 多书真并发（唯一大件，设计稿 `docs/superpowers/specs/2026-07-23-multi-book-parallel-design.md`）
  → 明暗线期 4 候选（核销 missed→自动补写）。
  **坑位备忘（都是实测踩过）**：
  ① useAutoNovel.ts/useAgentChat.ts 混合行尾，Edit 常失败——一律 python 补丁（断言 count==1）；
  ② Bash heredoc 会吃反斜杠转义——补丁脚本用 Write 写文件再跑，TS 里换行用 String.fromCharCode(10)；
  ③ 真机验证必须 vite build + cargo build --release + 重启 exe（release 嵌 dist）；
  ④ CDP 测试脚本 `scratchpad/cdp-g5-15-chapter-test.mjs`：env NOVGEN_RUN_LABEL/NOVGEN_TEST_ROOT，
  WATCH_ONLY=1 纯盯盘，readState 已修（读 books/<id>/，根目录 state 不刷新）；
  ⑤ 目标计时器比墙钟快——判断"卡死"前先跑 `date` 对表；
  ⑥ git 规矩：conventional 前缀+中文+尾行 Co-Authored-By: Kimi Code <noreply@moonshot.cn>，
  版本只走 `node scripts/bump-version.mjs <major|minor|patch> "说明"`（自动 commit+tag），push 必须公子明说。
- **当前待办（最新，对齐 GOAL.md，2026-07-26 更新）**：核心清单已基本清完——G1-G5/G6/G7/G7.5（期1-3）/
  G7.6（期1-2）/G7.7（两期）/G7.9/G8（期1-2）/G10（含逆向导入 v0.23.0）/G11（三期）/G12/G13 全落。
  **唯一剩的大件：G8 期3 多书真并发**（两条管线同时跑+并发闸≤2，设计稿在
  `docs/superpowers/specs/2026-07-23-multi-book-parallel-design.md`）。
  次级待办：G7.6 期3（beat 字数偏差校验/信息密度闸/章末钩程序校验/情绪核销不兑现→触发返工）、
  G7.8（拷问瘦身/滚动快照/文风模式层）、明暗线期 4 候选（核销 missed→自动补写）。
  挂起：G8.5 流程定义数据化、G11 MCP 暴露（商业化触发再做）。
- **v0.27.0（2026-07-25）**：G7.6 期2 情绪落点核销（Auditor 逐拍核销 beatSheet 情绪兑现、
  证据必须正文原句、爽点声明/落地数进 emotionAudits 卷报、连续 800 字无情绪转折程序红线
  emotionPacing.ts、新程序闸 emotionAudit/emotionFlatline 进技能报告；只核销不返工）+
  G12 SK-FORGE 四件（定调双轨推导纵向 Layer 0-3+横向三追问/核心元素移除测试进 checkTuningDoc/
  拷问官第十支平台调性番茄四条/指令防上轮污染 instructionPollution.ts 扫 agent_skills.json）+
  史官反AI味两条（禁频率化数字显科学/禁哲学命题式感慨）。
  新文件：`src/prompts/agents/emotionAudit.ts`、`src/utils/emotionAuditResult.ts`、
  `src/utils/emotionPacing.ts`、`src/utils/instructionPollution.ts`（各配 spec）。
- **v39 验收读数（2026-07-26 凌晨完本，v0.27.2，15/15 章 42477 字）**：
  定调双轨一次过（v37/v38 的误杀修复生效：v0.27.1 调性标签跳过 + v0.27.2 定调师自修剪 elements）。
  三卷明暗线核销 8/8 露头、遮罩/章节奏/情绪红线全 0 触发。
  **红旗**：① 文风指纹 28.8 分——句长中位 6 字（目标 22-23）、短句比 0.72、对白段 46%、
  分隔符密度 0.0215（上限 0.003 的 7 倍，"每章最多 1 处"没拦住）→ 归 G7.8 文风模式层；
  ② plotLine 校验 12 项违规（canon 单次检查）+ 拷问闭环 0%——程序抓出的结构问题没有修复回路；
  ③ emotionAudit 13/15 失败（证据全半角/空白不一致判死）→ v0.27.3 已修（文字骨架匹配+失败原因具体化）；
  ④ motivationAudit 6/16 失败（覆盖率 62.5%）——同类证据匹配问题待排查。
  已知测量盲区：G8 期1 后根目录 auto_novel_state.json 不再刷新（状态在 books/<id>/ 下），
  CDP 测试脚本 MARKER 会被砚秋转述改写（v39 已改模糊锚点+WATCH_ONLY 模式）。
- **⚡ 2026-07-24 晚（Claude 会话，接 Kimi 卡住处续）**：
  - **v0.12.8 canon 交汇点密度收口（G7.7 拆层回归修复）**：V27 真书实测暴露拆层后暗线层
    独立生成、无密度上限/无卷数约束 → 交汇点暴涨（34 vs 正常约 11）、后置堆末章（B15 计划露头 7 个，
    1800 字一章写不下）、revealBy 引用不存在的第 15 卷（全书才 3 卷）→ 核销 47% 漏埋（三卷全 failed）。
    修：`src/utils/canonPlotDensity.ts`（18 测）+ coerceCanon 收口调用——每明线段被交汇引用≤2、
    超额丢弃且保每事件≥1、revealBy 夹到 [1,卷数]；canon.ts 核心/暗线 prompt 传真实 targetVolumes+段数收紧。
    V27 真实数据实测 34→21、revealBy 16 处夹回。**期4 auto-rewrite（核销 missed→自动补写）待 V28 残余量定粒度**。
  - **v0.12.9 活跃工作单固定面板**：AgentStudio 把活跃工作单钉在输入框上方（像常驻 todo，随勾单实时更新、
    不随聊天滚走）；内联卡收窄为仅渲染已终结的（`state!=='active'`）。useAgentChat 导出 `activePlanCard`。
  - **v0.12.10 导航加「对话」返回入口**：公子实测进藏本等工具页后回不到对话——根因 toolNav 无「对话」入口、
    openChat 有 busy 守卫（跑批中项目树锁死）。修：sidebar-nav 顶部加始终可用的 `to="/"` router-link。
  - **⚠️ M2.7 网络挂起（真实生产隐患，未修）**：V28 真书复验时 canon 核心层（M2.7，32768 大 JSON）
    在 building-canon 三次连挂——minimax 网络抖动导致 stream trickle，**600s 超时没能硬中止挂死的 stream，
    管线死等**（网络一抖整本书卡死）。绕行：把 V28 测试工作区的 Architect 路由（=config `analyst` 键，
    见 factory_config.rs::resolve_role_key）改走 deepseek-v4-flash（仅测试区，生产默认仍 M2.7）。
    **待补：给 canon 调用加真·硬超时兜底（挂死自动失败→重试/降级），别死等。**
  - **待办**：v0.12.8/9/10 均 vue-tsc+vitest+vite build 过，但**真机视觉/行为验证未做**（V28 测试实例锁着
    release 二进制，cargo 重建需先停 V28）；V28 走 DeepSeek 重跑中，出核销漏埋读数后推进期4。
- **藏书项目语义（2026-07-22 晚落地）**：完本播报带"备份到 GitHub 私库"选项；**删除=全删**
  （deleteArchivedBook/__confirm_delete_current__/书架删除均级联删名下项目对话，不再挪闲话）；
  **归档=收起不删**（library_index 的 archived 标记，书架已归档折叠区可恢复）。
  注意区辨：砚秋 archive_book 工具是"在写书收进藏本"，与书架"归档（隐藏）"是两回事。
- **重复回复（已修）**：工具结果带确认选项（cancel/delete 确认流）时链条未停——她的问句式
  回复被判"还有活"继续跑，同一番话说两遍（#30/#31 完全相同气泡实例）。修：outcome.options
  与 present_options 同款停链。
- **删除卡沉底（已修）**：她 tool_calls 纯调用回复为空时，确认卡曾挂到旧气泡沉底——
  公子实测"删书删不掉"的真相（旧卡其实能点）。现：没说话就开新气泡带卡。

**当前待办（按优先级）**：⚠️ 本节已被 07-24 状态定论与 GOAL.md 取代——以 GOAL.md 为准。
1. ~~用户验收三层反推规划产物~~（已验收闭环，见 07-24 G5 条目）。
2. 用户人工阅读五章样章 → 侍从链路接为砚秋子代理（"写完这本书"她自主点火）。
3. 注入机制实现（spec 已落盘：2026-07-21-servant-directive-injection-design.md）。
4. 分层记忆深化（人物弧线/卷摘要层）+ 通用化清理（样书硬编码输入化）。
5. 文中文档时间线的审读官专项（目前只有提示词层约束，无确定性闸）。

### ⚡ 2026-07-21 状态定论（覆盖 07-19 交接——主线已落地，别再按交接文档的"待办"重建）（历史存档，非权威入口）

**07-19 交接文档列的主线已全部落地**（详见 git log 8d3e83f..f32dde0 与 §6 末尾条目）：

- **砚秋已是自主 agent**：主循环结构件（工作单/自旋熔断/插话打断/随时返工/单轮收口）、
  **驾驶模式**（大方向工件停在她手里，她 advance_pipeline 逐步推进、审阅、向公子呈现；
  该工具是**阻塞式**——"等这一步跑完"收在工具内部，别依赖她重试）、
  工具可靠性体系（few-shot/事前点名/动作译官/句式确定性兜底/督促/熔断）。
  **用户纠偏生效：问题全是系统设计，没有换思考模型。**
- **原生 function calling 已落地**（2026-07-21，真机验证通过）：concierge 走 OpenAI 兼容
  tools/tool_calls 通道，不再正文手搓 JSON——空口应承的总根子已除。43 个工具 schema
  （42+present_options，数量与 ACTION_NAMES 联动断言）；llm.rs ToolCallAggregator 聚合
  增量分片；供应商不支持 tools 自动降级回旧 JSON 协议（保留 fallback）。
- **三刀已接**（spec `2026-07-21-yanqiu-agent-three-blades.md`）：
  ① `dispatch_subagent` 通用子代理派发（polisher 史官/scout 采风/editor 审读/structor 译官，
  独立流式实例、5 分钟超时、子代理无工具故无嵌套）；
  ② 规则级权限 `permissionRules`（后写优先，update_canon/author_setting/kb_push 默认 ask
  走哨兵确认，deny 直拦；有自带确认流的工具不接管）；
  ③ `discuss` 只读讨论态（权限药丸三态循环 step→auto→discuss，写工具全拦只留读/查/聊/记）。
- **Slice 0.5 五章连跑已通过**（run slice05-20260721054102，5/5 completed，首轮成功率 92.9%）。
  八轮真机迭代八类失败九道确定性修复（终末机械闸清污/终末对账清污+内部复检/误挂靠铁律/
  裁决与正文泄露闸/闸收窄到指令域/裁决禁踢皮球）。**等用户人工阅读五章样章
  （novgen_spike/chapters-1-5-for-reading.txt）点头后，才把侍从链路接给砚秋自主点火。**
- **GitHub 知识库**（spec 2026-07-18）：私有仓 Yirinhana/novgen-novels，kb_push/kb_pull 已真机
  首推验证（novel/<书名>/ + style/ 结构）。PAT 在凭据管理器（github_pat.omni-factory，与
  minimax/deepseek 同形态）。git 子进程隔离全局 gitconfig（用户有 gh-proxy 重写），
  smart-HTTP 用 Basic x-access-token（不认 Bearer）。
- **文风调教**：factory_config.styleTemplate=主人写作风格.md+真章实例；砚秋双技能
  （主人文风/主人设定风格，带"格式不进正文"边界闸）；精修 novel-samples.md 用户范本在前；
  spike styleExemplar 范本四+专名扩充。用户番茄四本书已确认（冥渊幽舫/最后的阿萨辛/
  灰烬时刻/祭品新娘）。
- **伏笔台账**（分层记忆第一块）：foreshadow_add/payoff/drop 三工具、史官每章注入未兑现
  伏笔、卷间汇报带伏笔清单。按书隔离。
- **上下文压缩**：长观察入档截断存头尾；历史压缩两段式（关键事实+经过）+确定性东家指令存档。
- **操作日志现代化**：ToolLogCard（作/妥/误/止印+耗时+文件字节变更）+ PlanStateCard
  （工作单状态机）；静态"正在…"垫话已清（进行中态统一由工具卡承担）。
- **分模型定价**：modelPricing.ts（M3/V4-Flash/V4-Pro/mida 免费池），llm.rs 已补
  stream_options.include_usage（此前 usage 恒 null，统计从未工作）。

**当前待办（按优先级）**：
1. 用户人工阅读五章样章 → 侍从链路接为砚秋子代理（"写完这本书"她自主点火）。
2. 注入机制实现（spec 已落盘：2026-07-21-servant-directive-injection-design.md）。
3. 分层记忆深化（伏笔之外：人物弧线/卷摘要层）+ 通用化清理（样书硬编码输入化）。
4. 精修界面小坑：refiner 角色名误导（实际走 editor）、refinedChapters 刷新不恢复、无停止按钮。
5. 意图分诊路由（返工三种模糊度的结构化分诊，用译官同款小模型，备用不急）。

### ⚡ 2026-07-19 方向定论（接手先读，覆盖此前"精修工具"的方向）（历史存档，非权威入口）

用户明确拍板：**砚秋要的是一个真正的自主 agent（像 Claude Code / opencode，专精写网文）——
自己规划、在连续循环里自己调工具链、自己产出全部文件、指挥子代理、自己审核，全程自主，
只在真正需要用户拍板处才停下来问。她不是"一问一答、单步调工具"的聊天机器人。**

- 当前架构（对话 → 单步 action → 停）是**错方向，别再精修它的工具 bug**。
- 差的两样：真正的 **agent 主循环** + 撑得起自主决策的**思考模型**（M3 连开书都空口应承、扛不起，
  需换 GLM-4.6 / K2；用户已给 opencode=zhipu GLM-4.6、mimo=mida.ai 免费池 K2/GLM/M2/DeepSeek）。
- **完整交接见 `docs/superpowers/specs/2026-07-19-novgen-agent-vision-handoff.md`（接手必读）**；
  架构设计见 `docs/superpowers/specs/2026-07-19-yanqiu-agent-architecture.md`。
- **严重教训**：本轮工具输出有渲染故障，Read/Grep/Bash/node-stdout 大量假数据——**核实一律用
  `vue-tsc`/`vitest`/`git`**，绝不信"成功"输出（见 memory feedback-chinese-and-verify-reality）。
- 本轮已修（聊天机器人补丁，自主重构后可能被替换）：set_seed 开书空口应承兜底（commit 4fdf1e2）、
  spike 凭证降级+决策拟人化+AI句硬拦（8f8f9a2/6d3d7f9）。


### 用户是谁 / 想干嘛

一个人自用。核心诉求早已从"一键跑批"升级为**"这是一个 agent 产品，不是对话模拟"**：
用户要的是一个有名有姓、有人设、有真实工具权限的 AI 主理人（**砚秋**），能聊天开书、
能真的执行操作（删书/搜索/读文件/改配置）、默认逐步请示而不是闷头全自动、每一步操作
用户都要能看见"她到底做了什么"。用户是资深网文读者/作者，对连贯性极度敏感，也对"agent
嘴上说做了但其实没做"零容忍——这类问题优先级高于新功能。

### 当前状态（v0.7.0，2026-07-16）—— **agent 为根**：砚秋是圆心，管线是她的工具

#### Slice 0.5 听雪庐多侍从风险验证（2026-07-16，进行中，尚未验收）

用户已将 `docs/superpowers/specs/2026-07-15-novgen-qianqiu-subagent-writing-system-design.md`
v0.2 设为 Codex 长期实现目标。实施计划见
`docs/superpowers/plans/2026-07-15-novgen-slice-0.5-risk-spike.md`。正式接管现有管线前，必须先用
3-5 章隔离实验验证结构化调用、任务并发、单书提交和实际质量。

当前已经落地但**尚未接入正式书籍**的隔离地基：

- `src/utils/structuredResultAdapter.ts`：对象/数组结构化提取、确定性控制字符修复、调用方 Schema
  校验和截断拒绝；缺失人物/剧情/证据等语义时只报错，绝不由程序补造。
- `src/runtime/subagents/`：每次 attempt 独立流客户端，取消互不串扰；同任务新代次作废旧结果；
  最多一次语义 repair，随后按计划 retry/fallback；账本记录每次尝试。
- `src/runtime/books/bookCommitQueue.ts`：同书串行、跨书并行，提交前检查 run、版本、锁和用户指令
  版本，支持幂等回执和“提交成功但响应丢失”恢复。
- `src/runtime/spike/`：实验书把章节、台账、版本和回执收进单个原子 JSON 状态，候选文件单独保留
  prepared/committed/discarded 诊断状态；路径固定在 `novgen_spike/`，不触碰用户正式资产。
- `src/runtime/spike/chapterSpikeDag.ts`：每章 43 个固定阶段，角色节点按参与者动态追加；角色推演后，
  序监、监制、试读官、凭证官四位侍从并行审查，失败依赖会阻断后续提交。
- `src/runtime/spike/spikeChapterRunner.ts`：写前预检、砚秋仲裁、确定性门禁、正文机械检查、两轮定向
  返修、返修指令核验和最终砚秋门禁已接成真实 stage worker；每轮返修后重新经过四维审查。
- `src/runtime/spike/spikeMechanicalReview.ts` / `spikePrecision.ts` / `spikeRevisionValidator.ts`：
  对截断、字数、章节身份、未经授权的精确值、重复段落、普通说明长段、AI 否定转折句式、计算机
  隐喻、知识泄露和部分物理矛盾做确定性拦截；编辑稿与返修稿会聚合返回全部 blocker/high 问题。
- `src/runtime/spike/spikePrompts.ts` / `spikeSample.ts`：固定五章风险样书、角色私有知识包、候选动作
  与权威事实隔离、未来编号章节禁写、四维审查提示和砚秋裁决提示已落地。
- `src/runtime/subagents/taskRuntime.ts`：真实尝试链是主模型 -> 一次语义纠偏 -> MiniMax-M2.7 ->
  MiniMax-M3；每次 attempt 独立落盘。DeepSeek 遇到 401/402 后本次运行熔断，UI 明示余额问题并
  改走备用模型，不会对每个侍从重复烧失败请求。
- DeepSeek 正式岗位已在前端默认、设置页、快捷菜单和 Rust 运行路由统一锁定
  `deepseek-v4-flash`；旧运行配置加载后也会归一化，MiniMax 岗位不受影响。

2026-07-16 当前代码门禁：44 个 Vitest 文件、404 项测试和 TypeScript 全绿；同一源码已完成
Vite production build 与 Tauri release 构建，产物为 `src-tauri/target/release/novgen.exe`、
NSIS 和 MSI。release EXE 已真机启动并从 `/novgen-spike?autorun=1` 运行真实模型。

**真实运行证据（接手者必须读，不能只看绿测）：**

- 最近一次：`D:\Omni-Factory\shared_workspace\novgen_spike\runs\slice05-20260716135904`。
  运行到第一轮四维审查、砚秋汇合和独立裁决核验后，由 Codex 主动取消最终四维复核，避免未验收
  文本提交。报告状态 `cancelled`，17 个结构化任务，首轮成功率 58.82%，语法修复率 5.88%，
  语义重试率 11.76%，16 次 fallback，总耗时约 13 分 20 秒，平均首 token 1.615 秒。
- 写前序监正确抓住 ChapterBrief 中“城市级遗忘机制 / 集体遗忘制度”的越权泄露，谋篇师返修后
  复检通过；证明写前纠偏闭环与锁定事实门禁真实工作。
- 初稿因长度不足和未经授权的精确值发生语义重试；编辑尝试 6 次、耗时约 8 分 24 秒，确实清掉
  “二十分钟 / 一百倍 / 三分之一”等精确值后才通过结构与机械验证。
- 四位侍从真实并发；取消最终复核时，四个正在运行的任务均按独立 stream 正确取消，正式实验
  状态没有提交章节。原子提交和取消隔离没有在这轮暴露数据污染。

**P0 反证（Slice 0.5 当前不合格的原因）：**

1. 最终编辑稿仍凭空新增 `WD-40`、铜钥匙材质、姐姐到店说“留着”的旧事、藏青外套和线头、
   老式座钟、振动工具后遗症、公交车末排座位等事实。它们没有权威来源，且部分会反向固化人物
   经历或世界设定。
2. 凭证官却 `approved: true`，声称“所有事实均有当场证据支持”；其 `globalImpact` 还主动说出
   第四章人物和第五章机制，说明审查知识包本身未严格隔离未来信息。序监、监制、试读官和砚秋
   随后发生同源误判，甚至把藏青外套等幻觉列为“保留优势”。
3. 当前“凭证审查”只是另一轮自然语言判断，没有要求每个具体主张引用可验证的 source id；
   机械门禁能抓数字、句式和显式泄露，却无法证明普通叙事细节有出处。因此四审全绿不等于事实
   接地，现阶段绝不能写入正式书籍。
4. 四审虽然任务并行，但 DeepSeek 余额不足后全部实际落到同一 MiniMax 备用链，错误高度相关；
   这不是模型层面的独立交叉验证。
5. MiniMax 编辑链仍不稳定：首个输出夹带 `<think>` 与正文分析，后续多次保留同一错误，直到第
   6 次才结构化通过。供应商流式响应没有 usage，报告 token 为 0；成本和长跑预算尚不可验证。
6. 目前只得到第一章的未通过样本，3-5 章验收、跨章连续性、单书正式提交恢复和人工追读裁决
   均未完成。不要把“43 阶段跑起来了”写成“Slice 0.5 已完成”。

**（2026-07-17 更新）claim-source ledger 代码侧已全部落地**（spec：
`docs/superpowers/specs/2026-07-16-spike-claim-ledger-design.md`，plan：
`docs/superpowers/plans/2026-07-16-spike-claim-ledger.md`，commit 90c6f74..dc78404）：
双侧记账（写作方 claims 申报 + 凭证官 M3 异源提取）+ 程序三重对账（引证逐字/来源索引/
UNDECLARED_UNSOURCED_CLAIM 强制并入砚秋裁决）；凭证官与试读官知识包砍到章内权威，输出命中
泄露标记确定性拒绝；new-invention 显式登记经砚秋 adopt/remove，adopt 跨章可引用（资产 v2），
remove 后引证未消失确定性熔断；机械闸新增拉丁词元与锁定事实顶撞两条，a6 幻觉终稿已固定为
回归 fixture（WD-40/铜钥匙必拦，公交末排布景必不误伤）。441 项 Vitest、类型检查、Vite build、
21 项 Rust 全绿。**但真实模型重跑与人工阅读未完成，Slice 0.5 仍不合格**：先全 MiniMax 重跑
第一章（用户已批准）并人工逐段读，通过后连跑固定五章。不要提前把实验类替换进
`useAutoNovel.ts`，也不要把前端多文件连续写入误称为事务；正式书籍需要单独的原子提交适配。

**最新范式（2026-07-13/14 拍板，最重要，覆盖此前一切"管线为中心"的假设）：**
NovGen 是一个 **agent 应用，agent（砚秋）才是地基和圆心**，不是管线。砚秋 = 网文
**作者 + 主编 + 所有文件（设定/canon/章节/状态）的制作者**本人；管线/译官/史官只是她
差遣的手。此前把管线当引擎、砚秋当"外面按按钮的操作员"的架构被判定为**方向性错误**。
方向宪章见 `docs/superpowers/specs/2026-07-13-novgen-agent-rooted-charter.md`，**新会话
动砚秋/管线相关设计前先读它**。配套记忆：`memory/project-agent-rooted-vision.md`。

**砚秋的两段式人设（硬设计）**：分界线是"出文件"这个动作。① **出文件前**（谈种子/剧情/
设定的构思期）= **主动引导的导师**，抛差异化方案、教门道、给 Claude Code 式选择卡，不必
事事请示；② **出文件后**（定稿设定/圣经/大纲/每章落稿）= **审批者**，交用户过目、附建议。
声口"小女子"不变。

**这两天落地的四刀（都真机验证过）**：
- **刀一·设定制作权 + 译官 subagent**：砚秋把谈定的散文设定**逐字定稿**（`author_setting`
  → `authored_setting.md`），内部译官（`structor.ts`，复用 Architect role）从散文**接地**
  派生结构化 canon（禁止发明、分段防截断、接地校验）；管线检测到已定稿即跳过生成。
  spec：`docs/.../2026-07-13-slice1-setting-authoring-design.md`。
- **刀二·主动引导人设**：重写 `concierge.ts`（作者/主编/导师）+ mdLite 表格渲染 +
  选择卡纵向堆叠 + 只呈自然语言。**M3 常不吐 `options`/不套 JSON**——用
  `agentActions.ts::synthesizeChoiceOptions` 从正文"名字——说明"格式**兜底合成**可点选项
  （接进 parseAgentTurn 全部三条路径：正常/salvage/fallback）。见 memory
  `project-minimax-m3-options-resist.md`。
- **刀三·章节创作权**：`rewrite_chapter`（对话式定向重写任意章，复用 `regenerateChapter`）+
  `undo_chapter`（`AutoNovelChapter.previousContent`，内容↔上一版互换=redo）。
- **刀四·补 8 块 naive 用户缺失功能**：成本预估（`costEstimate.ts`）+ 成本片 + 成品打包
  `package_book`（简介/书名/标签→`book_meta.json`，`packager.ts`）+ 文风文件上传（HTML
  file input，无新依赖）+ 出错人话化自愈（`errorExplain.ts`）+ 人物一览
  （`canonRoster.ts`）+ 导航 tooltip + **发车过程可视化活动条**（跑批时脉冲+最新日志+每秒
  跳动计时器，证明"没卡死"）。

**（历史）v0.6.0 agent 化外壳**：v0.5.2 的长篇管线（§3/§6 仍是连贯性地基）之上长出三栏
工作台（书架/对话/资产）主入口，旧 `/auto` 精控界面退居幕后（路由保留、导航隐藏）。

**砚秋现在真正拥有的能力**（`src/utils/agentActions.ts` 白名单，~30 个工具，一律五处
同步：白名单 + validateAction + executeAction + humanizeToolName + concierge.ts 工具表）：
- **设定制作**（v0.7.0）：`author_setting`（逐字定稿散文设定→派生 canon）、`update_canon`
- **章节创作/编辑**（v0.7.0）：`rewrite_chapter`（定向重写，可带指令）、`undo_chapter`
  （恢复上一版）、`draw_chapter`（同章多稿）
- **成品打包**（v0.7.0）：`package_book`（简介/书名候选/标签→`book_meta.json`）
- **管线操控**：开书（set_seed 引导+确认卡）/ 暂停继续停止 / 观点注入（章级即熄灭，
  按 id 精确消耗防竞态）/ 改卷纲 / 卷间与逐章审批放行
- **权限模式**：`set_approval_mode`
- **书籍管理**：`delete_book`（当前书可删，双确认+清 publishing 镜像+自动翻新页）、
  `archive_book`、`rename_book`、`export_book`
- **真联网**：`web_search`（Tavily 主引擎 + DDG 备胎，key 存共享工作区的
  `factory_config.json`）、`web_fetch`（curl 直取正文，默认系统网络；失败时兼容
  `OMNI_HTTP_PROXY` / 本地 3067 代理）
- **文件读取**：`import_style` / `import_skill`（Rust `read_user_file` 白名单 txt/md）
- **抽卡**：`draw_chapter`（同章多稿并行，各自独立 `useAgentStream` 实例）
- **庐务**：技能库（`add_skill` 等）、三层记忆（`remember`/`forget`/`switch_profile`）、
  角色模型路由（`update_role_config`，她能自己给自己或别的角色换模型）

**权限模式是这轮改造最核心的产品判断**（v0.6.0）：默认 **`approvalMode: 'step'`**——
设定圣经出稿停、大纲/卷纲出稿停，等用户放行才继续；`'auto'`（完全访问）
才是老的全自动。输入卡上有权限药丸随时切换（全自动态显赭黄警示）。**这是硬性产品要求，
不是可选项**——新会话改动 gate 逻辑前先确认没有破坏这个默认。
**（2026-07-20 修，交接文档 §5.5 用户拍板）章节默认不再逐章停靠**：砚秋连续自主写，
用户随时插话喊返工（`rewrite_chapter` 跑批中也能用：系统先 cancel 收笔→重写→resume 续跑；
`sendUserMessage` 在砚秋工具链忙时会打断当前链条接插话，不再静默吞消息）。想恢复每章都停
用 `set_chapter_review` 工具（`chapterReview` state 开关，默认关，逐章闸在 useAutoNovel 章末条件里）。
**（v0.7.0 修）完全访问=真·全自动**：所有闸（含 canon/卷间）一律跟随权限模式——
`confirmSeed` 里 `reviewCanon`/`volumeReview` 曾硬编码 true，导致 auto 下仍停在"圣经待检阅"。
现改为 `stepMode = mode === 'step'` 决定；运行中切到 auto 会清掉 canon/卷间检阅标记，并立即释放
`awaiting-canon-review` / `awaiting-volume-review` 等已有停靠。停在闸时顶栏有赭黄"等你放行"指示条（`isAwaitingReview`），
跑批时有活动条——两态明确区分，别再混淆。

### v0.7.0 稳定化交接（2026-07-15，后续 agent 先读）

正式稳定化提交是 `f991975`，注释标签是 `v0.7.0`。这次不是再加一层 UI，而是把
**Agent 可靠性、桌面可移植性和发布安全边界**补齐：

- **产品形态**：只交付 Windows Tauri 桌面应用（exe / NSIS / MSI），不维护或部署独立 Web
  产品。Vue 仍是 exe 内嵌渲染层，**不要误解成可以删除 Vue 前端源码**。
- **会话与取消**：`useAgentChat.ts` 用 turn id + chat id 阻断旧异步回写，所有入口先锁
  `busy`；会话和索引经 `SerialTaskQueue` 串行落盘，关窗前 `flushPersistence()`。用户点
  “停止”会从 `useAgentStream.cancel()` 一路调用 Rust `cancel_llm_stream` / `AbortHandle`，
  同 stream id 的旧任务清理也不能误删新注册项。
- **完全访问**：`approvalMode: 'auto'` 是真全自动，会跳过 canon、圣经、大纲、章节和卷间
  全部审核闸；运行中从 step 切 auto 会立即释放现有停靠。默认值仍必须是 `step`。
- **Agent 工具边界**：`import_style` / `import_skill` 两个“读取用户给出的任意本地绝对路径”
  工具是用户明确要求保留的核心能力，**不准删除或改成只能读工作区**。Rust 仍只允许
  `txt/md`、最大 2 MB。网页正文标为 external，不进入后续普通历史；external 只可继续
  `web_fetch` 同一次搜索结果里的精确 URL，绝不能借提示注入调用本地文件或写入工具。
- **联网安全**：`search.rs` 拒绝凭据 URL、本机/私网/链路本地/CGNAT/基准网段，DNS 与每跳
  重定向都校验；curl 默认走系统网络，失败才使用 `OMNI_HTTP_PROXY` 或可达的本地 3067
  兼容代理。同一次搜索可安全细读多篇已列结果。
- **桌面可移植性**：个人 `C:\Users\...` / `E:\Omni-Factory-UI` 运行时硬编码已移除。
  `factory_config.json` 的唯一写入位置是共享工作区，旧项目根配置会首次读取后迁移；流日志
  统一走 `tracing`。API key 仍在 OS 凭据管理器，keyring service 和数据层标识不得改名。
- **生产收口**：回复流、会话写盘、CSP、devtools、窗口下限、SSRF、无用 IPC 与 Tauri
  shell/fs 插件都已处理；版本只在 `src-tauri/Cargo.toml` 维护。301 项 Vitest、20 项 Rust
  测试、类型检查、Vite 生产构建、Tauri release 和桌面黑盒均通过。

最终产物在 `src-tauri/target/release/novgen.exe` 与 `target/release/bundle/{nsis,msi}`。
唯一已知非阻断警告是 bundle identifier `com.omni-factory.app` 以 `.app` 结尾；Windows 无碍，
为避免改变安装身份本次没改。远端 URL 仍含内联凭据且当前分支大幅领先远端，清理凭据和
push 前必须重新向用户确认。MimoCode 审查生成的 `.mimocode/` 临时目录已在用户确认后删除。

**这轮改造踩过的真实 bug 类别**（都已修复，但同类模式要警惕，别在新功能里重犯）：
1. **空口应承**：LLM 在 reply 里说"这便去搜"但 action 字段是 null，工具根本没被调用。
   现有四层防线（事前提醒 / 事后督促 / 双重上下文隔离 / 链尾强制收口），仍会有漏网——
   出现类似问题先看 `useAgentChat.ts::looksLikeCommand` 和 `runAgentTurn` 的 depth 逻辑
2. **竞态**：跑批中途注入的观点被章末全量消耗烧掉（该章 prompt 早就发出去了）。
   教训：涉及"写作中途插入状态、写作结束后消耗状态"的地方，一律按 id 精确记账，
   不要用"写完就全量清空"这种简单粗暴的写法
3. **数据源不统一**：App.vue / AgentStudio.vue 曾各自持有一份 `library_index.json`
   副本，导致删书后要切页才刷新。教训：藏本/项目树相关数据一律用
   `useAgentChat.ts::libraryCache`（导出的共享单例），不要在消费方本地 ref 再读一份
4. **镜像未清**：删除当前书清了 `library_index.json` 但没清 `publishing_state.json`
   （藏本"当前书"视图的真实数据源），导致"删了但还在"。教训：任何"删除/清空"操作，
   先搜一遍这个实体在哪些镜像文件里出现过，一个都不能漏
5. **流式乱码**：Rust 端逐 chunk `from_utf8_lossy` 会把跨 TCP 分包的中文字符切成两个
   U+FFFD 永久写进正文（全库曾有 2000+ 处历史损伤）。`llm.rs::drain_valid_utf8` 已修，
   新加流式读取代码必须复用这个模式，不许自己写 lossy 解码
6. **跨书污染**（v0.7.0）：全局工作区文件（`authored_setting.md`/`studio_bible`/`world_state`/
   `story_canon`/`book_meta` 等）只在"种子句变化"时清，复用同句种子开第二本就漏残留，写出
   Frankenstein 书（陈默种子顶着神尸 canon）。教训：`start()` 非 authored 的新书**无条件清
   全部 per-book 文件**（start 只开新书、续跑走 resume，无条件清安全）；authored 设定用
   `authoredPending` 标志绑定"即将开的这本"。
7. **M3 不吐 options / 不套 JSON**（v0.7.0）：MiniMax-M3（deepseek 亦然）引导回合常直接吐
   markdown 纯文本、不套 `{"reply":...}`，或列了选项却不填 `options`。堆 prompt/换模型都
   无效。代码侧兜底：`escapeControlCharsInJsonStrings`（裸换行 JSON 修复）+ `synthesizeChoiceOptions`
   （正文"名字——说明"合成选项）接进 parseAgentTurn 全部路径；打包类指令 M3 爱自己写进对话，
   `runAgentTurn` 里加"用户明确要打包却没调工具→系统直接代调 `package_book`"的兜底。
   **教训：M3 工具调用不可靠是通病，别指望 prompt——关键动作要有代码侧代调兜底。**
8. **模型天生写长**（v0.7.0）：字数 prompt 约束无效（目标 800 写 2566），硬闸门重写也压不到
   很小的目标。已提到最多 2 轮压缩重写，但根治不了——realistic 目标（2000-2500）匹配模型
   天然长度就没事，别设过小目标。

### 你（下一个会话）该干什么

**（2026-07-17 下半）第一章真机重跑已通过并原子提交**：经六轮全 MiniMax 运行迭代
（29a0b90..f188952，每轮失败都修掉一类真实摩擦），run `slice05-20260717062445`
44.9 分钟走完 46 阶段并提交第一章（结构化首轮成功率 76.7%）。验收核对：终稿零
危险词零拉丁词元；对账 finding 真实驱动首轮返修；**铜材质顶撞闸在第二轮裁决里
真实拦下模型再次写铜并强制清除**（KEY_TRUTH_MATERIAL_COPPER_CORE）；泄露标记只
出现在按设计持有全局真相的序监/监制/砚秋工件里，凭证官/试读官/对账全净。真机
迭代中拍板的四个调整（有测试固化）：① 后续轮次对账只对新增文本追责
（PRIOR_ROUND_CLAIM，治随机提取×终点硬闸=随机死刑）；② M3 退出全部全文岗位
（六轮 0/11 全文 JSON 成功），凭证官主链 analyst（M2.7）；③ 日常小量词
（一/两/几次）不再触发精确值闸；④ 带有效来源的 new-invention 按 sourced 归一化。
终稿在 `D:\Omni-Factory\shared_workspace\novgen_spike\chapter-1-final-for-reading.txt`
**等用户人工阅读**（最高验收标准）。

**（2026-07-17 晚）用户首次人工阅读判决不合格**（未一句一段/偏文艺/句读错配/不贴番茄
浅阅读，见 memory `feedback-tomato-shallow-reading`），经 42e07c9..434c112 五连修
（文风规则重写、机械闸一句一段校准、吗呢句号错配检查、试读官改番茄读者人设、凭证与
写作两侧 claims 单条剔除代替整件否决、字数线按 M2.7 天然长度校准至 0.52、场景节拍展开
指令），run `slice05-20260717114144` 20.2 分钟通过并提交（首轮成功率 86.4%，语义重试率
9.1%）。新终稿 66 段/1650 字/89% 短段占比，已覆盖写入同一阅读文件，**再次等用户阅读**。
已知残余：① 章长 1650 < 2300 目标——M2.7 天然长度所限，DeepSeek 复岗后回调 0.52 系数；
② 终稿第 100 行"客运站拆成建材市场"与第三章契约（停运客运站有站台监控）冲突——单章
验证网无法抓跨章契约冲突，属五章连跑时第三章序监的职责，届时验证。

**下一步**：用户读过第一章点头后，`/novgen-spike?autorun=1` 连跑固定五章（支持
`&chapters=1,2` 子集参数），检查跨章状态、知识隔离、invention 跨章引用、返修上限、
取消、同书原子提交和恢复回执。五章没有真实完成前，保持实验路由，不接正式藏本。
提交到当前分支时不 push，commit body 写清“真实模型暴露了什么 → 硬门禁怎样证明修复 →
哪个运行目录可复查”。

**已知但暂不紧急的技术债**（有余力再做，不是本轮主线）：
- `auto_novel_state.json` 瘦身（长篇每章全量重写两次）
- `ChapterRenderer.vue`（~5900 行）拆分（精控模式文件，用户已很少用到）
- Rust `factory_config.rs::provider_for_role` 兜底 if-else 链表驱动化
- 商业化预备（登录/DB/安全，用户已拍板"之后再说"，见
  `docs/superpowers/specs/2026-07-11-user-audit-backlog.md` 的 P3）
- backlog 里未做完的：自定义工作区路径（架构级，动存储根目录，需谨慎设计）、
  记忆分 book 层级、藏本阅读器/精修工厂进一步美化

**P2.5** 大胆加新组件/视图/composable，遵守 §5 硬规矩；砚秋的新工具一律走五处同步模式。

### 不许动的东西（硬红线）

- IPC 必须走 `@/api/ipc`（`src/api/ipc.ts`），不要 raw `invoke`
- 写盘必须 `atomic_write`（Rust 端）/ `writeSharedFile`（前端）
- 主题变量 `var(--paper)` / `var(--ink)` / `var(--accent)` 等，不硬编码 hex
- Rust 日志走 `tracing`，不用 `eprintln!`
- 用户已在 Windows 凭据管理器存了 `omni-factory / minimax_api_key`（Token Plan 125字符）+
  `deepseek_api_key`（35字符），**别清除**、别改 keyring service 名（品牌已改 NovGen，
  但 keyring service / 共享工作区路径 / `OMNI_SHARED_WORKSPACE` 等数据层标识**故意没跟着改**，
  改了等于丢用户的 key 和存量数据）
- `MINIMAX_BASE_URL` 是 `api.minimaxi.com/v1`（Token Plan），**别改回** `api.minimax.chat/v1`
- `factory_config.json` 是共享工作区里的用户运行时配置（含 Tavily key、砚秋模型选择等），
  **永远不进 git**；旧根目录文件只作首次迁移来源，后续统一由 `atomic_write` 写入共享工作区
- 权限模式默认必须是 `'step'`（逐步审批）——这是用户明确拍板的产品级硬要求，
  改 `createInitialState()`/`start()` 的默认值前必须跟用户确认

### 你被授权做的事

- 直接改任何 P0/P1/P2 相关代码，不用挨个问
- **每次改完代码，直接 `taskkill //IM novgen.exe //F` → `vite build` →
  `cargo build --release` → `Start-Process` 新 exe**（用户明确授权，见 memory
  `feedback_kill_rebuild_relaunch.md`）—— 就算用户正在用，checkpoint 会救进度
- 加新的 utils / composables / views 大胆加
- 拆大文件大胆拆
- 修 prompt 大胆改（但 chronicler / archivist / worldbuilder 改动要跑连贯性 sanity check）
- 加 vitest / cargo test 大胆加（`utils/` 下纯函数**必须**带测）

### 你需要问用户才能做的事

- `git push` / force-push / delete branch / rebase main
- 引入新的重量级依赖（新增 npm 包 / Rust crate）
- 改 API key（key 已经配好，别碰）
- 改架构级决策（例如"改用中间件网关代替直连 API"）

### 验收标准

**管线本体**（800 章长篇、卷纲展开、每章档案师、续跑、余额中断）已在 v0.5.2 实证达成，
没有回归迹象就不用重新验证。**agent 层**（v0.6.0+）的验收标准是**用户亲自真机黑盒测试**——
这是当前主要的验收方式，问题以"用户报现象 → 你复现修复 → 你 CDP 真机验证 → 用户下轮再测"
的节奏循环，不是一次性走查清单。

改 chronicler/archivist/worldbuilder/longform 的 prompt 后，**必须跑连贯性 sanity check**；
改砚秋（concierge）的 prompt 或工具后，**必须 CDP 真机跑一遍受影响的对话场景**——
"看代码逻辑对"不算数，历史上多次出现代码看着对、真机跑起来因 LLM 实际行为（如空口应承、
陷入 think 标签）而失败。见下方"本机怎么跑"。

### 交付形式

改一批 commit 一批，conventional 前缀，body 说清 why。尾巴带
`Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`（换成你自己的名字）。
**PowerShell 下 git commit 中文消息有坑**：消息里含 ASCII 双引号 `"` 会被 Windows argv
重新拆分导致提交失败——把消息写进 scratchpad 文件用 `git commit -F 文件`，或只用全角引号。

**别 `git push`**。用户会自己 push。

### 本机怎么跑（重要——npm 坏了）

`npm run xxx` / `npx` 在本机**跑不了**（全局 npm 前缀损坏，指向不存在的 D:\HomeWork）。
CLAUDE.md 别处提到的 `npm run check` 一律用下面的等价命令替代：
- 类型检查：`& "node_modules/.bin/vue-tsc.cmd" --noEmit`
- 前端测试：`& "node_modules/.bin/vitest.cmd" run`
- 前端构建：`& "node_modules/.bin/vite.cmd" build`
- Rust：`cargo test --lib --manifest-path src-tauri/Cargo.toml` / `cargo build --release --manifest-path src-tauri/Cargo.toml`

**跑批期间也能出下一版二进制（2026-07-27 建立）**：运行中的 `novgen.exe` 会锁住
`src-tauri/target/release/novgen.exe`，`cargo build --release` 到默认目录必然失败
（`error: failed to remove file ... 拒绝访问`）。改用独立 target 目录即可并行编译：

```powershell
cargo build --release --manifest-path src-tauri/Cargo.toml --target-dir E:
ovgen-build-next
# 产物：E:
ovgen-build-nextelease
ovgen.exe（实测 1.8 分钟，14.5MB）
# 跑批完本后直接 Copy-Item 覆盖线上 exe 或直接 Start-Process 这个路径
```

所以**源码改动、vue-tsc、vitest、vite build、cargo 并行构建全都不影响正在跑的书**——
唯一被跑批串行化的是"真机验证"（同一时刻只有一条管线，这正是 G8 期3 要解决的）。

**黑盒验证 exe**（无源码断言不算数，见 memory `feedback-blackbox-consumer-testing`）：
给 WebView2 开远程调试口再用 CDP 驱动——
`$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9223'` 后启动 exe，
连 `http://127.0.0.1:9223/json/list` 拿 page target，走 WebSocket 发 `Runtime.evaluate`
点按钮/读 DOM。跑批监控直接读 `auto_novel_state.json` 的 phase/chapters 即可。

---

## 1. 项目是什么

**NovGen**（雅号"听雪庐"）是一个 Tauri 2 + Vue 3 桌面应用，核心是一个有人设的 AI 主理人
**砚秋**——用户跟她聊天开书、她调度一整条长篇网文自动生成管线，把一句话种子扩成
完整长篇。v0.6.0 起，**对话是唯一主入口**，管线是砚秋背后的引擎，不再直接面向用户。

**架构分层**：

| 层 | 入口 | 是什么 |
|----|------|--------|
| **Agent 层（主入口）** | `/agent`（`AgentStudio.vue`） | 全屏三栏：书架（项目树，一书一项目多会话）/ 对话（砚秋）/ 资产（圣经·卷纲·章节，可手动编辑）。**这是用户唯一接触的界面** |
| **管线层（引擎）** | `useAutoNovel.ts` | 一句话种子 → 世界设定 → 故事圣经 → 卷纲 → 逐章写作 + 世界状态维护。砚秋通过工具调用驱动它，用户不直接看管线状态机，只看砚秋的转述 |
| **精控层（退居幕后）** | `/auto` `/studio` `/script` `/production` `/publishing` `/refinery` | v0.4-v0.5 的旧表单式多工厂界面，路由和代码**都还在**（回退零成本），但已从主导航移除。除非砚秋工具覆盖不到的边缘操作，用户不会去这些页面 |

**核心命题**（写代码前记住这个，管线部分和以前一样没变）：
- 用户跟砚秋聊一句话，管线在背后**默默**把设定圣经、卷纲、章纲、正文全弄出来
- 默认**逐步审批**（圣经/大纲/每章都停靠等放行），全自动是用户显式切换的例外
- 中途关应用要能 **续跑**，不能从头
- 长篇（>30 章）要走 **两级大纲 + 世界状态摘要** 才能不崩
- 砚秋的每一次工具调用都要让用户**看得见**（工具日志条 + 人话化 + 文件明细），
  "嘴上说做了但没做"是本项目最不能容忍的缺陷类别

---

## 2. 目录地图

```
E:\Omni-Factory-UI\
├── src/                       # Vue 3 前端
│   ├── views/
│   │   ├── AgentStudio.vue    # ★★ 主入口（/agent）三栏工作台，1500+ 行，改动最频繁的文件
│   │   ├── Dashboard.vue      # 案头（旧首页，已退出主导航，路由仍在）
│   │   ├── AutoNovel.vue      # 一键生成表单（精控层，退居幕后）
│   │   ├── NovelStudio.vue    # 创作中台（精控层）
│   │   ├── phase1/ phase3/ rendering/ refinery/  # 剧本/演绎/出版/精修工厂（精控层）
│   │   ├── reader/            # 阅读器
│   │   ├── ProjectHealth.vue  # 校勘（审阅队列 + 健康度）
│   │   ├── FactoryConfig.vue  # 设色 · 模型路由配置（含 concierge 角色）
│   │   ├── Settings.vue       # 预算 / API key / 单章硬预算
│   │   └── ...
│   ├── composables/
│   │   ├── useAgentChat.ts    # ★★★ 砚秋的大脑：tool-loop、~30 工具执行、多会话、
│   │   │                        权限模式播报、流式回复、四层空口应承防线，1300+ 行
│   │   ├── useAutoNovel.ts    # ★ 管线引擎（长篇支持 + 逐步审批 gate + 手动编辑 API）
│   │   ├── useAgentStream.ts  # SSE 流式调用 + 自愈重试 + 思考过滤
│   │   ├── usePanelWidth.ts   # 三栏分界线拖拽（localStorage `novgen.ui.*`）
│   │   ├── useProduction.ts   # 演绎工厂状态与 orchestrator（精控层，1800+ 行）
│   │   └── useResizable.ts    # 面板拖拽（精控层旧组件用）
│   ├── components/            # 抽取出来的可复用组件（modal.css 等，精控层为主）
│   ├── api/
│   │   ├── ipc.ts             # ★ 唯一允许的 Tauri invoke 出口（类型化，含 searchWeb/
│   │   │                        fetchWebPage/readUserFile 等 agent 工具的 wrapper）
│   │   └── llm.ts             # invokeAgent / invokeAgentStream 兼容层
│   ├── stores/
│   │   ├── project.ts         # 项目状态 + 按章成本 + 单章硬预算
│   │   ├── factoryConfig.ts   # 每个角色的 provider/model/temp（含 concierge + tavilyApiKey）
│   │   └── agent.ts           # 角色元信息（icon/color/displayName）
│   ├── prompts/agents/
│   │   ├── concierge.ts       # ★★★ 砚秋 system prompt：两段式人设(导师/审批)+工具表+行动铁律
│   │   ├── structor.ts        # ★ 刀一 译官：散文设定→结构化 canon 的接地翻译（禁止发明）
│   │   ├── packager.ts        # 刀四：据设定/canon 生成简介/书名/标签
│   │   ├── seed.ts chronicler.ts director.ts adversarial.ts worldbuilder.ts longform.ts
│   │   │                        # 管线各角色 prompt（精控层同源，agent 模式也复用）
│   ├── utils/                 # 纯函数 utilities（都有 vitest，243+ spec）
│   │   ├── agentActions.ts    # ★★★ 工具协议：白名单+校验+JSON 抢救解析+裸换行修复+选项合成
│   │   ├── agentSkills.ts agentMemory.ts  # 技能库 / 三层记忆纯函数
│   │   ├── canonFromProse.ts  # ★ 刀一：JSON 截断判定 + canon 接地校验（禁止译官发明）
│   │   ├── authoredSetting.ts # ★ 刀一：逐字捕获定稿散文（取用户原文，不经 concierge 复述）
│   │   ├── costEstimate.ts    # 刀四：开书前成本/时长预估
│   │   ├── errorExplain.ts    # 刀四：管线错误人话化 + 自愈选项
│   │   ├── canonRoster.ts     # 刀四：canon→人物一览可读文本
│   │   ├── streamingReply.ts  # 流式打字机效果：半截 JSON 里抽取 reply 字段
│   │   ├── mdLite.ts          # 气泡内轻量 Markdown 渲染（先转义防 XSS 再变换，支持表格）
│   │   ├── viewpoints.ts      # 小观点注入（按 id 精确消耗，防写作中途竞态）
│   │   ├── productionParsers.ts productionSnapshot.ts productionFormatters.ts
│   │   │   sceneAuditParser.ts projectHealth.ts novelStudioArchitecture.ts diff.ts
│   │   │                        # 精控层遗留 utils（仍被 agent 层部分复用）
│   ├── router/index.ts        # `/agent` 是主入口，旧精控路由全部保留可达
│   ├── App.vue                # ★ 全局 app-shell：侧栏项目树 + 工具导航 + 无边框窗口控制
│   └── types/index.ts         # 共享类型（Outline / Character / Chapter 等）
│
├── src-tauri/                 # Rust 后端
│   ├── src/
│   │   ├── lib.rs             # run() + init_tracing + invoke_handler 注册表
│   │   ├── llm.rs             # ★ 所有 LLM/streaming 命令 + `drain_valid_utf8`
│   │   │                        （跨 chunk UTF-8 安全拼接，别绕过它自己写 lossy 解码）
│   │   ├── state.rs           # 共享工作区路径 + atomic_write + `read_user_file`
│   │   ├── keys.rs            # API key 加载（env → keychain → 文件）
│   │   ├── search.rs          # ★ web_search（Tavily 主 + DDG curl 备胎）+ web_fetch
│   │   │                        （系统 curl.exe，不用 reqwest——会被 TLS 指纹识别拦截）
│   │   └── factory_config.rs  # 角色-模型路由（含 concierge + tavily_api_key 字段）
│   ├── Cargo.toml             # tracing / keyring / reqwest / regex
│   └── tauri.conf.json        # productName="NovGen" / mainBinaryName="novgen"
│
├── docs/superpowers/
│   ├── specs/2026-07-10-agent-mode-design.md      # agent 化改造原始设计
│   ├── specs/2026-07-11-user-audit-backlog.md     # 用户实测 backlog（P0-P3）
│   └── plans/2026-07-10-novgen-agent-mode.md      # 首批 10 任务实施计划
│
├── design-prototypes/DESIGN-SPEC.md  # 书斋现代化视觉规范（三栏布局/token/组件）
├── .github/workflows/ci.yml   # frontend + rust 两个 job
├── package.json               # name="novgen-ui"，npm run check 本机跑不了见 §0
├── vitest.config.ts           # 前端测试（301 spec）
└── .npmrc                     # only-built-dependencies（esbuild + vue-demi）
```

---

## 3. 关键领域概念

### 角色（Roles）

前后端一致的字符串 id，参见 `stores/factoryConfig.ts` 里的 `FactoryRoleKey`：

| id | 中文 | 干什么 |
|----|------|------|
| `concierge` | **砚秋 / 主理人** | ★ 用户唯一直接对话的角色，默认 MiniMax-M3，65536 maxTokens |
| `analyst` | 题材分析师 | 起手评估市场 |
| `worldbuilder` | 设定师 | 从种子扩世界圣经 |
| `Architect` | 编剧 | 短篇：flat 大纲；长篇：卷纲 |
| `Critic` | 审稿 | 剧本工厂对抗（精控层） |
| `Auditor_Prime` | 监制 | 剧本终审 + 长篇档案师 |
| `Master_Director` | 总导演 | 演绎工厂调度（精控层） |
| `Actor_A/B` | 演员 | 演绎工厂对白（精控层） |
| `Chronicler` | 史官 | 逐章正文；长篇里也承担"卷章展开" |
| `refiner` | 精修师 | 去 AI 味 |
| `planner` | 细纲师 | 出版工厂章纲（精控层） |
| `continuity` | 连续性序监 | 章间校对（精控层） |

`getAgentDisplayName()` 在 `utils/productionFormatters.ts` 里做 id → 中文映射；
`humanizeToolName()` 在 `useAgentChat.ts` 里做**工具名 → 中文动作描述**的映射
（"read_chapter" → "读取第 N 章"，用户明确要求过不许让她说英文字段名）。

### 砚秋的工具协议（改工具前必读）

新增/改动砚秋的任何能力，**五处同步**（漏一处会在 review 或真机测试时炸）：
1. `src/utils/agentActions.ts`——`AgentActionName` 联合类型 + `ACTION_NAMES` 白名单 +
   `validateAction()` 参数校验
2. `src/composables/useAgentChat.ts`——`executeAction()` 的 switch 分支（真正执行）
3. `src/composables/useAgentChat.ts`——`humanizeToolName()`（工具日志给用户看的中文名）
4. `src/composables/useAgentChat.ts`——`ACTION_TOUCHED_FILES`（工具日志的文件明细 chips）
5. `src/prompts/agents/concierge.ts`——工具表条目（她怎么知道这个工具存在、何时用）

协议本身：LLM 每轮输出 `{ reply, action?: {name, args}, options? }` 一个 JSON 对象，
`reply` 必须是第一个字段（前端靠它做流式打字机效果）。危险操作（删书、停止）走
`__xxx__` 哨兵 option，用户点击后确定性执行，不再经过 LLM 二次确认。

### 数据流（共享工作区）

**路径解析** 在 `state.rs::shared_workspace_root()`：
1. `OMNI_SHARED_WORKSPACE` 环境变量（测试用）
2. 旧路径 `D:\Omni-Factory\shared_workspace`（**仅存在时用**，保留老数据）
3. `%APPDATA%\omni-factory\shared_workspace`（新装默认）

**关键文件**：
- `auto_novel_state.json` — 管线核心状态（phase/chapters/canon/viewpoints/approvalMode…）
- `world_state.json` — 长篇档案师维护
- `authored_setting.md` — ★ 刀一：用户逐字定稿的散文世界观（存在即"已定稿"，`start()` authored
  模式用它当权威圣经、跳过世界构建）。**开非 authored 新书时 `start()` 无条件清它**（防跨书污染）
- `book_meta.json` — 刀四：成品打包（简介/书名候选/标签），资产栏「简介」的数据源
- `studio_bible.json` — 设定圣经（六段结构；authored 路径下不用它、用 authored_setting.md）
- `story_canon.json` / `story_status.json` / `story_actions.json` — 故事圣经三件套
- `publishing_state.json` — ★ 藏本"当前书"视图的真实数据源（每章实时镜像）；
  **删书/清空当前书时必须连它一起清，否则藏本显示"删了但还在"**（真实踩过的坑）
- `library_index.json` — 藏本归档索引；`library_book_<id>.json` — 单本归档快照
- `agent_chats_index.json` + `agent_chat_<id>.json` — 砚秋多会话（一书一项目多会话）
- `agent_skills.json` — 庐中技能库；`agent_memory.json` — 三层记忆
- `factory_config.json` — provider/model 路由 + Tavily key，位于共享工作区；旧根目录配置首次
  读取后自动迁移

**写盘一律走 `atomic_write`**（tmp + rename），从不直接 `tokio::fs::write`。

### 管线（砚秋背后的引擎，逐步审批版）

```
一句话种子（用户跟砚秋聊出来）
  ↓
[building-world]  worldbuilder 扩圣经 → studio_bible.json
  ↓ approvalMode==='step' → [awaiting-bible-review] 停靠，砚秋播报，用户放行才继续
[building-canon]  总设定师定故事 canon（角色卡/动机/结局走向）
  ↓ → [awaiting-canon-review] 停靠（这条 gate 一直都在，不受 approvalMode 影响）
[planning-outline]
  短篇（≤30 章）：Architect 一次 flat outline
  长篇（>30 章）：Architect 只出卷纲（5-15 卷）
  ↓ approvalMode==='step' → [awaiting-outline-review] 停靠
[writing-chapters + expanding-volume 交替]
  循环：
    - 长篇：如果当前卷章纲没展开 → 先展开
    - Chronicler 写这一章（prompt 带：当前卷 + 世界状态 + 观点注入 + 最近章摘要）
    - 长篇：Archivist 更新 world_state.json
    - chapterReview 开关（默认关，2026-07-20 起章节默认不停靠）且 step 模式且非全书最后一章
      → [awaiting-chapter-review] 停靠，砚秋播报本章概要，用户放行才写下一章
  ↓
[completed] mirror 到 publishing_state.json，砚秋播报完本，自动归档进藏本
```

`approvalMode: 'auto'`（完全访问）时上述所有 `awaiting-*-review` 一律跳过，行为等同
v0.5.x 的老全自动模式。**长篇阈值**在 `useAutoNovel.ts::LONG_FORM_THRESHOLD = 30`。

---

## 4. 每次动手前必看

### 快速起手 3 命令

```powershell
# 装依赖（pnpm 11，见 ENGINEERING.md）
pnpm install --no-frozen-lockfile

# 全套本地校验（本机 npm wrapper 已损坏，使用项目 bin + cargo）
& "node_modules/.bin/vue-tsc.cmd" --noEmit
& "node_modules/.bin/vitest.cmd" run
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --lib --manifest-path src-tauri/Cargo.toml

# 起桌面 dev；Vite 只作 Tauri 内嵌渲染层
& "node_modules/.bin/tauri.cmd" dev
```

启动 dev 端口 1420；HMR 生效。改 Rust 需要重启。

### 发 release

```powershell
# 1. 版本号只改 src-tauri/Cargo.toml；tauri.conf 不重复维护，package.json 也不放版本号
# 2. 跑上面的全套检查，再正式桌面打包：
& "node_modules/.bin/vite.cmd" build
& "node_modules/.bin/tauri.cmd" build
# 3. exe 在 src-tauri/target/release/novgen.exe，安装包在 target/release/bundle/
# 4. 验证 exe 可启动后，git commit + git tag -a v0.x.y -m "..."
```

Tauri 打包会生成 msi/nsis，较慢，只在正式发行时跑。

### CI

`.github/workflows/ci.yml` 两个 Windows job：
- frontend：`pnpm install` + `vue-tsc --noEmit` + `vitest run`
- rust：`cargo check --locked` + `cargo test --lib`

Windows-only 是有意的（Tauri exe 目标平台）。

---

## 5. 硬规矩（违反就是要 revert）

### 5.1 IPC 调用 **必须** 走 `@/api/ipc`

不要直接 `import { invoke } from '@tauri-apps/api/core'`。当前只有 3 个文件例外：
- `src/api/ipc.ts`（wrapper 自身）
- `src/stores/project.ts`（历史遗留 `invokeTool` 死代码指向的 gateway 命令，见文件内注释）

新写 Tauri 命令，同步：
1. Rust 端 `#[tauri::command] pub` 函数（在 `llm/state/search/keys` 之一）
2. `lib.rs::run()` 的 `invoke_handler!` 里加对应 `模块::命令`
3. `src/api/ipc.ts` 加类型化 wrapper
4. 调用方从 `@/api/ipc` import

### 5.2 状态文件写盘走 `atomic_write`

任何新加的 `save_*_state` 命令，写盘用 `crate::state::atomic_write`。
读盘用 `tokio::fs::read_to_string`（读不用原子）。

### 5.3 主题/样式

- 颜色**全部**走 CSS 变量：`var(--paper)` `var(--ink)` `var(--accent)` 等
- **不要**硬编码 `#fff`、`#3b82f6` 之类的 hex —— 会在暗/亮主题之间跳
- 字体走 `var(--font-serif)` / `var(--font-sans)` / `var(--font-mono)`
- 圆角走 `var(--radius)` 或 `var(--radius-lg)`（2px / 4px）
- 新组件如果是 modal，`@import '@/components/modal.css'` 用 `.omni-modal-*` 骨架
- 新文件**不加 emoji**（AI 味来源之一）

主题定义在 `src/App.vue` 的 `<style>` 块，两套 tokens：`:root[data-theme='light']` 和 `[data-theme='dark']`。

### 5.4 日志

- Rust：用 `tracing::info!(target = "omni::xxx", key = value, "message")`，不用 `eprintln!`
- 前端：composables 内部用 `console.log/warn/error`；对用户可见的日志走 store 或组件 ref

`RUST_LOG=omni::stream=debug` 可以看具体某个模块。

### 5.5 测试

新加纯函数 utils **必须** 带 vitest。放同名 `.spec.ts` 在旁边。命名对齐现有的：
- `productionParsers.spec.ts`
- `sceneAuditParser.spec.ts`
- `productionSnapshot.spec.ts`

复杂业务逻辑（有 Tauri IPC）不用测 —— 依赖太深，测了也是骗自己。

Rust 端新加 pure 函数（不依赖 tokio runtime 或 Tauri state）就 `#[cfg(test)] mod tests` 放同文件底部，参考 `state.rs::tests` 的 `atomic_write` 4 个测试。

### 5.6 版本控制

- 用户明确要 commit 才 commit
- **绝不**在无 commit 意图时 `git commit`
- commit 消息用 conventional 前缀：`feat(area)` / `refactor(area)` / `fix(area)` / `chore` / `test` / `ci` / `docs`
- Body 说清楚**为什么**改（不是流水账），最后一行加 `Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>`
- 每次 release 打 annotated tag：`git tag -a v0.x.y -m "..."`
- **绝不** `git push` 除非用户明说

#### ★ 全局版本规矩（2026-07-22 公子拍板，任何会话/agent 必须遵守）

1. **任何代码修改，前后都要 git 提交并标注版本号**——功能改动落地即提交，不许攒一堆裸奔的工作区。
2. **语义化版本（major.minor.patch），按改动类型递增**：破坏性/架构级 → major；
   新功能（新架构层/新工具/新界面能力）→ minor；修复（bug/文案/小调整）→ patch。
3. **版本号唯一源 = `src-tauri/Cargo.toml` 的 `version` 字段**，tauri.conf/package.json 一律不放
   版本号（防多处漂移）。改版本只许走 `node scripts/bump-version.mjs <major|minor|patch> ["说明"]`——
   它会改版本号、提交 `chore(release): vX.Y.Z`、打 annotated tag `vX.Y.Z`，一气呵成。
4. **每次版本提交必带 git tag（vX.Y.Z）**，任意版本可追溯可回滚；tag 不 push（push 仍需公子明说）。

---

## 6. 已经解决的东西（别再动）

见 `docs/USER_GAPS.md` —— 12 个 gap 全部划掉了。特别注意：

- **强制通过** 不是 pass，是 `chapter.forcedApproval` 打标 → 健康度 danger 提示复核
- **章节 diff** 走 `snapshotBefore(chapter, reason)` → `previousContent` → `ChapterDiffModal`
- **审阅队列** 在 `utils/projectHealth.ts::buildReviewQueue`，Dashboard 校勘按钮显示 badge
- **按章成本** 在 `stores/project.ts::chapterCostMap`
- **单章硬预算 abort** 在 `stores/project.ts::chapterBudgetState()` → ChapterRenderer 的 auditLoop 顶部 check
- **API key** 优先 OS Credential Manager（`keys.rs` 三段解析）
  - 当前用户实际存的 key：`omni-factory` service 下 `minimax_api_key`（125 字符 Token Plan）
    与 `deepseek_api_key`（35 字符）。**不要**主动清除。
- **Bible 自动生成**（一键模式核心承诺，v0.4.1+）
- **余额不足自动暂停**（v0.5.1+）：`useAutoNovel.ts::classifyErrorKind()` 识别 402 /
  `insufficient_balance` / `quota_exceeded` / `账户余额` 等 → phase 切到
  `'insufficient-balance'` → UI 黄色卡片 + "充完了，继续写"按钮。**不重试**（省钱）、
  **不 mark chapter error**（干净续跑）、跨重启 canResume 正常。
- **MiniMax 路由到 Token Plan（国际）**（v0.5.1+）：`MINIMAX_BASE_URL` = `https://api.minimaxi.com/v1`
  （不是 domestic minimax.chat）。前端 `PROVIDER_PRESETS.minimax` 同步。domestic 若之后要接
  回来走 `custom` provider 手填 URL，或者拆两个 const。
- **章数上限 1000**（v0.5.1+）：`AutoNovel.vue` 起手表单 max 从 200 抬到 1000（`formValid` 也是）。
  用户的目标使用场景是 800 章 × 2500 字 = 200 万字。
- **长篇管线全套连贯性保障**（v0.5.2+，已实证）：mode 判定、两级大纲、lazy 卷展开、
  每章档案师 + 世界状态、上一章结尾原文注入、卷末钩子承接、标题查重。别再"重新实现连贯性"。
- **字数写后硬闸门**（v0.5.2+）：`callChronicler` 内 `invokeOnce` + `inRange`——越界超 20%
  带具体反馈重写一次，取最接近区间的稿。**prompt 层约束对字数无效，别指望改 prompt 能管住字数。**
- **创作契约注入**（v0.5.2+）：种子原句 + 硬性标签（无cp 等）作为【创作契约】块进每章 prompt，
  优先级高于细纲。改 chronicler 别把这块弄丢。
- **每章镜像 publishing_state**（v0.5.2+）：`mirrorToPublishingState` 每写完一章就调，
  藏本中途可读，且是**唯一的章节恢复源**（见下条）。
- **数据安全三层 + 镜像恢复**（v0.5.2+）：`start()` 覆盖前备份、`canResume` 覆盖
  idle-with-chapters、`onStart` 确认框。真出事从 `publishing_state.json` 重建
  `auto_novel_state.json`（见 memory `project-recovery-mirror`，脚本思路：529 章正文 ←
  镜像，卷结构 ← pretransform 备份，留空卷 lazy 重展开）。
- **藏本导出 TXT**（v0.5.2+）：`state.rs::export_text_file`（相对路径落桌面）+ NovelReader 导出对话框。
- **市场风格三档**（v0.5.2+）：`AutoNovelSeed.marketStyle` = tomato/general/free，
  `buildChroniclerSystemMsg` 据此裁剪番茄强制块。
- **Agent 化改造全套**（v0.6.0+，已实证）：三栏工作台主入口、砚秋人设 + ~30 工具、
  权限模式默认逐步审批、多会话项目树、真联网（Tavily+web_fetch）、文风/技能文件导入、
  资产分栏手动编辑、流式打字机效果、工具日志人话化、三栏拖拽、去 AI 味视觉清理。
  别再"重新实现 agent 层"——具体见 §0 当前状态段和 §3 工具协议段。
- **UTF-8 流式安全拼接**（已实证修复过 2000+ 处历史乱码）：`llm.rs::drain_valid_utf8`，
  别再自己写 `from_utf8_lossy` 逐 chunk 解码。
- **权限模式三新 gate**（v0.6.0+）：`awaiting-bible-review` / `awaiting-outline-review` /
  `awaiting-chapter-review`，与既有 `awaiting-canon-review` / `awaiting-volume-review`
  共用同一套 resume 重入语义。别再"重新设计审批流程"。
  （2026-07-20：`awaiting-chapter-review` 改由 `chapterReview` 开关控制，默认关。）
- **自主 agent 主循环结构件**（2026-07-20）：`utils/agentPlan.ts` 工作单——她 `update_plan`
  立单、系统在工具真实成功后勾单、收口时单上有未办步骤确定性驳回（空口应承的结构化对照）；
  同工具同参数连续 3 次自旋熔断；工具数 34 个（五处同步照旧）。
- **工具调用成功率体系**（2026-07-20，真机多轮实证迭代）：①行动指令全轮次"躲指令"检测
  （dodgedCommand：指令未落地前任何轮次收口都算空口，两次熔断如实告知）；②督促/事前提醒
  带 `suggestToolsForCommand` 工具建议（她空口多半是不知该调哪个，M3/DeepSeek 同病）；
  ③系统确定性播报（相位 watcher/里程碑）一律 `fromSystem`，不进她的上下文——真机实证她
  会把系统播报当自己说过的话鹦鹉学舌；④set_seed 扁平参数自动归一嵌套；⑤concierge 加
  四个正例 few-shot + 严禁"reply 里写完成体而 action 为 null"。
- **操作日志现代化**（2026-07-20）：`components/agent/ToolLogCard.vue`——先挂"进行中"卡
  （朱砂「作」印脉冲），完成后原位更新（妥/误/止印 + 耗时 + 每个文件字节变更 ±B/KB/新增）；
  `PlanStateCard.vue` 工作单状态机卡（墨线 spine + 节点 已办/进行中/待办 + 推进中/办妥/搁下）。
  全部走主题变量（朱砂/青瓷/赭黄/深绛/宣纸/墨）。
- **砚秋驾驶模式**（2026-07-20，"她不是传话人"的架构答案）：`start(driver:'agent')` 后大方向
  工件（设定圣经/故事圣经/大纲）出稿即停在新相位 `awaiting-agent-step`（不走用户审批闸），
  由她 `advance_pipeline` 逐步推进——工具等待下一工件并把产物摘要带回给她审阅（canon 摘要/
  卷纲列表/圣经提示），她审完向公子呈现、公子点头再进。大纲放行后史官接管连续写正文。
  confirmSeed 发车即触发她的驾驶回合。管线 resume 天然按产物续跑，agent 闸与用户闸互不干扰。
- **动作译官**（2026-07-20）：她第一轮没吐 action 且用户是指令时，专职小调用
  `extractActionFromReply`（用户指令+她的回复 → 工具 JSON，validateAction 校验）替她接上，
  从根上压"上一轮未附带工具调用"出现率；rewrite/remember 另有确定性句式兜底
  （parseRewriteCommand/parseRememberCommand）。掐停词（停/停下/掐停/先停）已入指令识别。
- **usage 统计修复**（2026-07-20）：llm.rs 流式请求补 `stream_options.include_usage`——此前
  usage 恒 null，token 统计从未真正工作；apiUsage 也已加入 project store 自动保存 watch。
- **汇报节奏**（2026-07-20）：章节成稿卡改为前 3 章每章一报、之后每 5 章一报（带累计字数）、
  完本必报；系统播报（相位/里程碑）全部 `fromSystem`，不进她的上下文（防鹦鹉学舌）。
- **管线里程碑播报**（2026-07-20）：auto 模式里程碑卡（设定圣经/故事圣经/大纲出稿、卷展开）+
  每章成稿卡（章号/标题/字数/摘要）实时进对话流——写作不再是黑箱干等。
- **分模型定价**（2026-07-20）：`utils/modelPricing.ts` 定价表（只收有公开来源的价：M3 促销
  $0.30/$1.20、V4-Flash ¥1/¥2、V4-Pro ¥3/¥6、mida 免费池 ¥0），`addApiUsage` 按 usage.model
  计费并累计 `apiUsage.byModel`；未收录模型回落设置页全局单价。useAgentStream 按角色配置
  附上模型名。顶栏成本片 tooltip 显示分模型明细。

**不要重新实现**这些，看现有代码找入口修改即可。

---

## 7. 已知边界（要动前先想清楚）

### 7.1 ChapterRenderer.vue（~5900 行）

出版工厂视图，还是最大的单文件。已经抽出去的：
- WritingSettingsModal / EditChapterModal / InterventionModal / ForeshadowingPanel
- ChapterDiffModal（版本对比）

剩下的大块难拆，都是深度耦合到 20+ refs：
- 全文细纲面板（planAnalysisResult / skeletonResults / expandProgress / lastDebugOutput / agentOutputs 等）
- Agent 输出日志面板
- 章节列表本体（chapters + selectedChapter + pendingIntervention + openActionMenu + 多个按钮回调）

拆需要**先重构状态**（拉到 store 或 sub-composable）再抽 UI。急着拆先容易 break。

### 7.2 useProduction.ts（~1850 行）

演绎工厂 orchestrator。已经抽出去：
- 状态序列化 → `utils/productionSnapshot.ts`
- 纯格式化 → `utils/productionFormatters.ts`
- 审核解析 → `utils/sceneAuditParser.ts`

剩下 `startProduction`（400 行 main loop）和 `directorParseScenes`（240 行）是有状态的核心 loop，需要设计 SceneRunner 类才能拆。

### 7.3 自动模式还没做

- Playwright / Tauri e2e 冒烟测试（但已有 CDP 黑盒驱动流程，见 §0"本机怎么跑"）
- ~~卷纲预览 gate~~ 已做（v0.6.0 `awaiting-outline-review`，逐步审批模式下默认开）
- 精修工厂对 400+ 章的虚拟滚动（章节列表现在直接 v-for，多了会卡）
- ~~档案师 retry~~ 已做（重试 + 连续 3 章熔断 + 写盘传染）
- ~~卷纲编剧输出不完整 fallback~~ 已做（两个编剧都重试 + 覆盖率断言 + 外层 JSON 容错解包）

### 7.4 已发现待修 bug（v0.5.1 开发中）—— **P0 三条已全部修复（2026-07-03）**

1. ~~**`start()` 从不设 `mode: 'long'`**~~ **已修**：`start()` 用
   `resolveNovelMode(seed.targetChapters, LONG_FORM_THRESHOLD)`（`utils/autoNovelGuards.ts`，带 vitest）。

2. ~~**短篇编剧静默截断章数**~~ **已修**：短篇大纲和长篇卷纲完成后都过
   `assertOutlineCoverage(flatCount, target)` —— 展平章数 < 目标 80% 直接 throw 进 error 分支。

3. ~~**世界构建师 JSON 解析失败率高**~~ **已修（且原诊断过时）**：解析**早就是**
   `extractJsonFromText` 宽容抽取 + prompt 已禁 markdown 包裹，真实问题是失败后静默降级
   为无 bible 继续跑。现在 `buildBibleFromSeed` 内部重试一次（余额/auth 类错误直接上抛），
   仍失败时：长篇 throw 停管线（bible 是连贯性关键依赖，不允许带病开写），短篇保留降级。

修复记录：见 `docs/superpowers/plans/2026-07-02-longform-p0-fixes.md` 与对应 commit。

---

## 8. 决策记录（为什么这样设计）

### 为什么自动模式跳过演绎工厂

演绎工厂让 AI 角色互相说话推剧情，质量上比史官"叙述"高 15-20%，但**慢 3-5 倍、贵 3-5 倍**。一键模式的用户契约是"扔一句话回来看小说"，慢不起。想要高质量走精控。

### 为什么长篇要两级大纲

一次让编剧输出 400 章大纲：
- DeepSeek/MiniMax context 塞不下，第 50 章就 truncate
- 每次写章都塞整本大纲：token 全烧掉
- 编剧根本没能力一次规划 400 章的因果链，输出会烂

两级：先出 10 卷梗概（编剧擅长的粒度），写到哪卷才 lazy 展开那卷。

### 为什么档案师用 Auditor_Prime 这个 role

不是因为它是审核 —— 而是想把这个"读章 → 输出结构化状态"的活儿路由到成本较低但推理稳定的模型。可以在 `/config` 页面改 Auditor_Prime 的 provider（现在默认走 DeepSeek Flash）。

### 为什么两套 pnpm-lock.yaml 和 package-lock.json 都留着

用户本机 npm 环境坏了，我们改成 pnpm 装 vitest。但项目原本有 package-lock.json。留着两个让任一 flow 都能装。见 `ENGINEERING.md` 的 "Continuous Integration" 段。

### 为什么修 hardcoded #fff 到 var(--paper)

v0.3.0 之前用户全屏亮蓝色（AI 味标志之一）。改成 paper/ink 后，Toggle 圆圈、按钮文字里的 `#fff` 就在朱砂上飘着一个白点，很突兀。已经系统性清了一轮，新代码继续遵守。

---

## 9. 快速答疑（新会话第一次读这个）

- **写代码前测试要跑吗**：改了 utils 或 store 跑测试；改了 Rust 跑 cargo test；大改全跑。
  **命令用 §0"本机怎么跑"里的 `node_modules/.bin/*.cmd` 版本，`npm run xxx` 本机跑不了**
- **改 prompt 要不要测**：不要，prompts 是纯字符串函数，测了没意义
- **能不能加新的 Tauri 命令**：能，但走 5.1 的四步
- **能不能新起一个 view**：能，`src/views/` 加文件 + `router/index.ts` 加路由；要不要进主导航看
  `App.vue::toolNav`（agent 化后主导航只剩藏本/精修/校勘/设色/设置，精控层新页面不进导航）
- **精修工厂能不能改**：能，但 `RefineryControl.vue` 是 1000+ 行，diff 逻辑复用 `utils/diff.ts` 别重写
- **加了组件要不要单独测**：Vue 组件视觉行为不测；里面如果有可提取纯函数就抽到 utils 测
- **git 相关**：**不要**在用户没明说时 push / force-push / delete branch / rebase main

---

## 10. 版本历史

- `v0.1.0-backup-before-plan-c` — 用户之前留的 tag
- `v0.2.0-plan-c-final` — 用户之前留的 tag
- **v0.3.0** — bible 编辑器 · 版本对比 · 章节重写菜单 · Rust 模块化 · 双主题
- **v0.4.0** — 自动模式落地 · Dashboard 大改 · FactoryConfig 6 处修复
- **v0.4.1** — bible 从 seed 自动生成 · chronicler 重试 · 实时 ETA
- **v0.5.0** — 长篇管线（两级大纲 · lazy 展开 · 档案师 · 世界状态摘要）
- **v0.5.1** — MiniMax 路由 Token Plan（`api.minimaxi.com/v1`）· `PROVIDER_PRESETS` 刷新 ·
  章数上限 1000 · `insufficient-balance` 余额暂停 UI + `classifyErrorKind`
- **v0.5.2-wip** — 本次会话（2026-07-03/04）**P0 全修 + 800 章实跑验证**：
  - P0：mode 判定 · 覆盖率断言（少交 throw / 多交 clamp）· worldbuilder 重试禁降级 ·
    档案师重试熔断写盘传染 · 两个编剧重试 + 诊断 + 外层 JSON 解包
  - 交互：`running` 响应式 ref（死按钮真凶）· runSeq 僵尸隔离 · 切页不假暂停 ·
    会话内暂停继续 · 回滚保种子清旧圣经
  - 质量：字数写后硬闸门 · 创作契约块 · 市场风格三档 · 上一章结尾原文注入 ·
    卷末钩子承接 · 标题查重 · 【序列N】格式 · 「不是A。是B。」拆句 AI 腔禁令
  - 功能：藏本导出 TXT · 每章镜像 publishing · 一键页内嵌阅读 · 文风上传即落盘
  - 安全：start 覆盖前备份 · canResume 覆盖 idle-with-chapters · onStart 确认框 ·
    155 万字误删从镜像成功恢复
  - **待办**：完本后精修去 AI 味（存量「不是A。是B。」约 1025 处，见 memory `project-deai-backlog`）
- **v0.6.0**（2026-07-10 ~ 12）—— **Agent 化改造，45+ commit，不是一次性交付而是持续迭代**：
  - 架构：品牌改名 NovGen（数据层标识不动）· 全屏三栏工作台成为主入口 · 无边框窗口 ·
    砚秋人设（听雪庐主人，古雅口吻，自称"小女子"）
  - Agent 能力：JSON action 工具协议（五处同步）· ~30 个工具（管线操控/书籍管理/联网
    搜索/文件导入/抽卡/技能记忆/角色路由）· 多会话项目树（一书一项目）· 流式打字机 ·
    工具日志人话化 + 文件明细 · 三栏拖拽 · 资产分栏手动编辑
  - **权限模式**（v0.6.0 核心产品决策）：默认逐步审批（圣经/大纲/每章都停），完全访问
    需显式切换，输入卡权限药丸
  - 根修的真实 bug 类别（详见 §0）：空口应承四层防线 · 观点竞态（按 id 精确消耗）·
    藏本数据源不统一（共享 libraryCache）· 删除未清镜像 · 流式 UTF-8 跨 chunk 乱码
    （`drain_valid_utf8`）· DDG 反爬（改用 Tavily 主引擎 + 系统 curl）
  - 遗留 backlog：`docs/superpowers/specs/2026-07-11-user-audit-backlog.md`
    （自定义工作区路径、记忆分层、商业化预备）
- **v0.7.0**（2026-07-13 ~ 15）—— **agent 为根重定位 + 四刀 + 稳定化发布，全程真机验证**：
  - **范式翻转**：从"管线为中心+砚秋遥控器"翻成"砚秋为中心（作者/主编/导师）+管线是工具"。
    方向宪章 `docs/.../2026-07-13-novgen-agent-rooted-charter.md`；记忆 `project-agent-rooted-vision.md`。
  - 刀一 设定制作权：`author_setting` 逐字定稿 + 译官 `structor` 接地派生 canon + 管线跳过生成 +
    canon 截断误诊根治 + 逐字捕获（取用户原文不经复述）
  - 刀二 主动引导人设：concierge 两段式重写 + mdLite 表格 + 选择卡 + 只呈自然语言 +
    `synthesizeChoiceOptions` 从正文兜底合成选项（治 M3 不吐 options）+ 裸换行 JSON 修复
  - 刀三 章节创作权：`rewrite_chapter` + `undo_chapter`（previousContent 互换）
  - 刀四 补 naive 用户 8 缺口：成本预估+成本片 · 成品打包 `package_book`（含用户明确要打包
    却没调工具时系统代调兜底）· 文风文件上传（HTML input 无新依赖）· 出错人话化自愈 ·
    人物一览 · 导航 tooltip · **发车过程可视化活动条**（脉冲+最新日志+每秒跳计时器）
  - 根修 bug（详见 §0 第 6-8 条）：跨书污染（start 无条件清 per-book 文件）· M3 工具调用不可靠
    （代码侧代调兜底）· 完全访问真全自动（闸门跟随模式，修 reviewCanon 硬编码）· 模型天生写长
  - 发布前审计修复（2026-07-14/15）：流式回复前后端可取消 · 会话 turn token 隔离 · 连点并发锁 ·
    会话写入串行队列与关闭刷新 · 外部网页提示注入工具白名单 · 私网/重定向 SSRF 防护 ·
    系统网络优先/代理回退 · 运行时配置迁移到共享工作区 · 个人硬编码路径清理 ·
    生产 CSP/devtools/窗口约束 · 旧硬编码 IPC 与未用 Tauri 插件清理。Agent 的本地路径文风/技能工具保留。
  - spec/plan：`docs/superpowers/specs/2026-07-13-slice1-setting-authoring-design.md` +
    `plans/2026-07-13-slice1-setting-authoring.md`；当前 301 项 Vitest + 20 项 Rust 测试全绿

发布检查见 §4 的 "发 release"。v0.7.0 以通过全套检查、桌面打包和真机黑盒验证的提交为正式 tag。
