# NovGen 网文 Agent 愿景与交接文档

> 日期：2026-07-19
> 用途：本轮 agent 额度将尽，交接给下一个 agent。**接手请先完整读本文档 + CLAUDE.md。**
> 本文档整合用户拍板的真正目标、当前状态、已修与待办、关键教训、落地路径。

---

## 0. 一句话目标（接手先记死这句）

**用户要的砚秋 = 一个真正的自主 agent，专精写网文——像 Claude Code / opencode 那样工作：
自己规划、自己在一个连续循环里调工具链、自己产出全部文件、指挥子代理、自己审核，
全程自主，只在真正需要用户拍板处才停下来问。她不是"一问一答、单步调工具"的聊天机器人。**

用户 2026-07-19 原话："我要的是这个"（确认上述理解）；"砚秋是主导，管线为辅，
砚秋不应该是工具人，而是有自己的思想，就像是人一样的存在"；"她就是一个真实的人。而不是数据库"。

---

## 1. 当前架构 vs 目标架构的根本差距（这是本轮最重要的认知纠偏）

| | 当前（错的方向，别再精修它） | 目标（用户要的） |
|---|---|---|
| 工作模式 | 用户说一句 → concierge LLM 吐一个 `{reply, action?}` → 触发一个固定工具 → **停下等下一句** | 给个目标 → 砚秋**自己连轴转**：reason→act→observe 连续循环，自己编排一长串工具直到把书做出来 |
| 砚秋角色 | 对话机器人 + 偶尔调工具（还常空口应承不调） | 作者+主编本人，自主 agent |
| 出文件 | 每步靠她当轮吐对 action，漏了就不出 | 她在循环里自己把设定/人物/大纲/正文一个个写出来 |
| 子代理 | 无真正调度 | 史官写作/采风联网是她的手下，她派活、她审核 |
| 用户介入 | 每步都要戳 | 只在关键决策点（题材走向、重大剧情）问用户 |

**中间差的两样东西**：
1. **一个真正的 agent 主循环**（能自己连续 想→做→看结果→再做，不是吐一个 action 就停）。
2. **一个撑得起自主决策的会思考的大脑**——M3（当前 concierge 模型）工具调用不可靠，
   连"开书 set_seed"都空口应承（见 §3），根本扛不起自主 agent。**必须换思考模型。**

**本轮教训**：我（上一个 agent）花了几轮在修"一问一答聊天机器人的工具 bug"（set_seed 兜底、
五处同步），被用户判定为没抓住本质。**接手别再走这条精修聊天机器人的路——方向是把砚秋重构成自主 agent。**

---

## 2. 关键技术现实与用户资源

- **模型**：M3 工具调用不可靠（空口应承通病，见 memory `project-minimax-m3-options-resist`）。
  自主 agent 需要可靠 tool-calling 的思考模型。
- **用户已给的资源**：
  - `opencode` CLI（已装，v1.17.3）= 登录 zhipu **GLM-4.6**（充了 10 刀），默认用免费 deepseek-v4-flash-free。
  - `mimo` CLI（mimocode，已装 v0.1.1）= mida.ai 网关，免费模型池：
    **moonshotai/kimi-k2-thinking、zhipuai/glm-4.6、minimaxai/minimax-m2、deepseek-ai/deepseek-v3.2**。
    base_url `https://api.mida.ai/openai/v1`，key 存 Windows 凭据管理器（用户会给/已给）。
  - 这些既可作**砚秋的思考大脑**（接进 NovGen 给 concierge 用），也可作**编码下手**
    （`opencode run "任务"` / `mimo`，用户明确允许用于辅助）。接新供应商进管线是架构级，
    动手前与用户确认（CLAUDE.md 硬规矩）。
- **通用化铁律**（用户反复强调）：管线逻辑通用，**书特定数据（设定/人物/锁定真相/物理规则/
  文风范本）全是输入，绝不硬编码**。实验台用固定样书当 fixture，真实产品由砚秋动态产出。
  待清理的硬编码见 `2026-07-19-yanqiu-agent-architecture.md` §4。

---

## 3. 本轮会话的产出与教训（接手必读）

### 已修
- **set_seed 开书空口应承**（commit `4fdf1e2`）：真机复现——砚秋聊完设定说"落种子"却反复不调
  set_seed（M3 通病），runAgentTurn 链尾代劳只兜底了搜索、漏了开书，确认卡永远不弹、书开不了。
  新增 `src/utils/seedSynthesis.ts` 的 `synthesizeSeedFromText`（从落种子文本提取种子句+题材+
  章数三要素，含中文数字"三百五十"→350），runAgentTurn 首轮无 seed 时代调 set_seed 弹确认卡。
  真机验证确认卡正常弹出。**注意：这是聊天机器人补丁，自主 agent 重构后可能整体被替换。**
- **spike 凭证提取降级容错 + 增大预算**（commit `8f8f9a2`）：对话密集章 grounding JSON 截断
  不再判死整章。
- **决策拟人化 + AI句终末硬拦**（commit `6d3d7f9`）：砚秋裁决带 deliberation 第一人称思考；
  "不是…而是…"AI句进 MUST_ELIMINATE 终末硬拦。

### 工具审查结论
- 砚秋 34 个工具的"五处同步"（agentActions 白名单+validateAction、useAgentChat 的 executeAction+
  humanizeToolName+ACTION_TOUCHED_FILES、concierge 工具表）**完整无缺口**（opencode 交叉验证一致）。
  所以工具问题不在静态接线，在运行时/LLM 行为（空口应承）——这恰恰印证了"需要自主 agent + 思考模型"。

### 严重教训：工具输出渲染故障
- 本轮出现大量**工具输出渲染故障**：Read / Grep / Bash / node 的 stdout 大量返回**假数据**
  （重复行、编造的文件内容、自相矛盾的布尔值）。曾据假数据以为做了一堆 commit/文档/rebuild，
  实际 git 停在旧 commit。
- **唯一可信的验证手段**：`vue-tsc --noEmit`（真实编译）、`vitest run`（真实执行）、
  `git log`/`git show`（真实历史）。文件写入用 `Write` 或 node fs（可靠），但**核实**必须靠
  typecheck/vitest/git，**绝不相信 Read/Grep/Bash 的"成功"输出**。见 memory
  `feedback-chinese-and-verify-reality`。

---

## 4. 待办（todo，本轮未完成）

1. **[主线] 把砚秋重构成自主 agent**：agent 主循环（连续 tool-use）+ 思考模型。这是用户的核心目标。
2. **五章实验跑通**（Slice 0.5）：被真机测 agent 打断（run 需重跑）。写作引擎地基，将来接到
   自主砚秋的"子代理写作"那块。最近 run 第一章能 committed，五章连跑仍需迭代。
3. **补本土化文风范本**（⑤）：styleExemplar 深学用户作品《冥渊幽舫》（用户是番茄作者花影翊柠）。
4. **通用化清理**：书特定硬编码（PHYSICAL_CONTRADICTION 锈/氧化、leak/contradiction markers、
   styleExemplar）→ 从砚秋设定动态派生。实验台跑通后深化。
5. **采风使联网 + 知识库 kb 同步 + 档案师分层记忆**：见 `2026-07-18-novel-kb-format.md`。
6. **全流程真机验证**（用户本轮想要但未做）：和砚秋边聊边确认，验证她能否自己写出对应的文件
   （设定 authored_setting.md / canon / 大纲 / 章节）——预期同样有空口应承，正是自主 agent 要解决的。

---

## 5. 落地路径（分三步，详见 `2026-07-19-yanqiu-agent-architecture.md`）

借鉴开源 agent：**CrewAI**（manager 委派 worker）+ **Reflexion**（自反思迭代）+
**MemGPT/Letta**（分层记忆）+ **确定性底线**（造假/泄露/逻辑矛盾硬拦、原子提交、收敛律）。

- **第一步**：给砚秋换思考模型（GLM-4.6/K2）+ 建 **agent 主循环**（连续 tool-use，替换当前
  "单步 action 就停"的 runAgentTurn 模式）。这是把聊天机器人变 agent 的关键一刀。
- **第二步**：分层记忆 + 档案师（跨章连贯、设定动态生长）+ 通用化清理硬编码。
- **第三步**：全流程自主（规划→设定→大纲→逐章写作→审核，子代理调度），只在关键处问用户。

**收敛律**（memory `project-spike-convergence-law`）贯穿全程：确定性门禁可整件否决；
模型意见/文风类只能定向返修 + 终末执行回路。自主 agent 的自由必须建在这条确定性底线上，
否则不收敛（20+ 轮 spike 血泪）。

---

## 5.5 用户介入与返工的协作模式（用户 2026-07-19 明确：自主 ≠ 甩手）

砚秋自主写作**不是全自动黑箱**，而是 human-on-the-loop：她自主连续产出，用户随时能读能改。

- **介入节奏**：砚秋一章接一章**连续自主写**（不每章停等放行），用户**随时能读任意章**，
  读到不满意就**随时插一句让她返工那一章**——她接受插入的返工指令、改完继续往下写。
  （区别于当前每章 gate 的 step 模式；这是"她连轴写 + 用户随时可打断返工"。）
- **自主边界**：**大方向（题材 / 世界观 / 大纲 / 人物）用户拍板**；具体每章怎么写**砚秋自主**，
  用户事后读了不满意再返工。
- **返工指令要能处理三种模糊度**（用户视情况给，都要能接）：
  ① 说清哪里不好 + 怎么改 → 照改那章；
  ② 只说"这章不行 / 没到位" → 砚秋自己诊断 + 重写；
  ③ 给个方向（节奏太慢 / 感情不够 / 爽点不足）→ 据此重写。
  **这要求砚秋有判断力——又一个必须换思考模型的理由。**

**设计含义**：agent 主循环要支持"连续自主产出 + 随时接受用户插入的返工指令"，
而不是"每章停等放行"。大方向 gate 保留，章节级默认不 gate（除非用户主动插话返工）。

## 6. 接手指引（下一个 agent 从这里开始）

1. **先读**：本文档 → CLAUDE.md（尤其 §0 使命简报、§5 硬规矩）→
   `2026-07-19-yanqiu-agent-architecture.md` → memory 的 `project-yanqiu-writing-directives`、
   `project-spike-convergence-law`、`feedback-chinese-and-verify-reality`、
   `project-agent-rooted-vision`。
2. **硬规矩**：中文输出；IPC 走 `@/api/ipc`；写盘走 atomic_write；主题走 CSS 变量；
   agent 工具五处同步；utils 必须带 vitest；**核实一律用 typecheck/vitest/git，别信渲染输出**。
3. **本机怎么跑**（npm 坏了）：`node_modules/.bin/{vue-tsc,vitest,vite}.cmd` + `cargo --manifest-path`；
   黑盒验证走 CDP（`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9223'` 启 exe，
   连 9223 驱动）。CDP 脚本样例在本会话 scratchpad（cdp-agent.mjs / cdp-openbook.mjs）。
4. **方向**：别再精修"一问一答聊天机器人"的单步工具 bug；把砚秋重构成**真正自己干活的自主 agent**
   才是用户要的。与用户确认模型选择后，从第一步（思考模型 + agent 主循环）动手。
