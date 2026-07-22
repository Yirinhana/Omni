# SPEC：SK-GRILL 技能比对与剧情反推合并方案

> 2026-07-23 公子提供其在 Trae 迭代的 `E:\自我\自我迭代\SK-GRILL.md`（plot-grill 技能，
> 仅完成大纲级，卷级未做），与 NovGen 现有三层反推+明暗线体系比对定稿。
> 用途：Codex 接手实施的统一需求规格。

## 一、两套体系各自的问题

### SK-GRILL 强于 NovGen 的地方（NovGen 的问题）

1. **对抗循环 vs 单次拷问**：SK-GRILL 是质疑者↔构建者多轮对抗直到"无明显漏洞"才放行；
   NovGen 拷问官是单次问答+最多一轮修订（修订稿解析失败就沿用首稿，漏洞留在 canon 里——
   真机已发生：3 处高危未修掉）。
2. **待决问题出口**：SK-GRILL 把"subagent 无法自行决策"的问题结构化升级给作者一次性拍板，
   且明确"平台市场决策不列入"的判定标准；NovGen 的发现项只进日志，公子该拍板的事没有出口。
3. **伏笔铺设与回收表**：SK-GRILL 列为输出必备件；NovGen 有运行时伏笔台账，
   但 canon 阶段不强制产出"埋设点/回收点"总表。
4. **层级门控明文**：大纲级确认前不进卷级；NovGen auto 模式可一路到底（用户自选，但
   质量门的存在性需要在文档里写明）。

### NovGen 强于 SK-GRILL 的地方（SK-GRILL 的问题）

1. **只完成大纲级**：卷级/章级未做（公子自述）；NovGen 已贯通 canon→卷→章。
2. **暗线是散文不是结构**：SK-GRILL 的"暗线因果链"是 markdown 文档，程序无法切片、
   无法防泄；NovGen darkLine 的 mask（readerSees/readerBlind）是字段，史官按章切片、
   遮罩泄露闸确定性拦截。
3. **无确定性校验**：SK-GRILL 全靠 LLM 对抗；NovGen 有 checkPlotLines/volumeGuards/
   findMaskLeaks/findEarlyLeaks/chapterPaceCheck 等程序闸。
4. **无权威数据层**：SK-GRILL 是文件驱动散文；NovGen 有 canon JSON（角色卡 schema/
   终局条件清单/endingPlan）作为全书唯一权威。
5. **无节奏控制**：SK-GRILL 无 pace/节奏带；NovGen 有 canon pacingCurve→卷 pace→章 pace。
6. **硬编码五卷**：SK-GRILL 大纲级输出"五卷明线框架"，规模适应性差（NovGen 有规模护栏）。
7. **对抗无预算**：未声明轮数/成本上限，实际运行有失控风险。

## 二、合并方案（实施需求，按优先级）

### R1 拷问官升级为对抗循环（grill-loop）
- 现状：grillStoryCanon/grillVolumes 单次调用 + 最多一轮修订。
- 改为：**质疑者（现拷问官 prompt）→ 构建者（带发现项重生成）→ 质疑者复核** 的循环，
  收敛条件：质疑者声明"无明显漏洞" 或 达到轮数上限（canon ≤3 轮、卷纲 ≤2 轮，防 token 失控）。
- 每轮把"修订说明"一并入日志（现在只有发现项计数）。
- 轮尽未闭环：按高危项数决定是否放行——高危>0 则 step 模式必须停靠让用户定夺，
  auto 模式放行但在卷报/操作日志红色标注"未闭环高危 N 处"。

### R2 待决问题出口
- 对抗循环中构建者声明"需要作者决策"的项，收敛为**待决问题列表**，
  在 canon/卷纲闸门播报里一次性呈现（带选项按钮：按推荐方案采纳/我要改）。
- 判定标准沿用 SK-GRILL：必须列入=世界观底层逻辑、角色核心动机分歧、剧情重大分支、
  设定矛盾取舍；不列入=平台调性相关（感情线节奏/爽虐配比/打脸频率/钩子设计），
  构建者按番茄调性自行决策。

### R3 canon 阶段产出伏笔铺设与回收表
- canon schema 加 `foreshadowPlan: [{ content, plantAt（弧段id）, payoffAt（弧段id或"末卷"）, servesMystery? }]`。
- 写正文时接入现有伏笔台账（foreshadow.json）：canon 定稿时把 foreshadowPlan 批量灌入台账
  open 状态，替代现在"写着写着手工 foreshadow_add"的依赖。
- 校验：plantAt<payoffAt、每条 mystery 至少一条伏笔服务（进 checkPlotLines）。

### R4 层级门控明文
- 文档与播报统一口径：canon（大纲级）未确认前不进卷纲——step 模式已是硬停靠，
  auto 模式在里程碑播报中注明"质量门已自动通过（完全访问）"，让跳过是显性的而非隐性的。

### R5 保留 NovGen 既有优势（不许回退）
- darkLine mask 结构化与史官切片、程序闸全家桶、canon JSON 权威层、
  三层 pace 节奏带、规模护栏。

## 三、关联待办（本 spec 外但同批记录）

- **项目会话隔离缺陷**：公子实测"不同项目会话之间的隔离似乎没做好"。待排查：
  chatIndex 的 bookId 归属边界（新书开会话/切换会话/删除级联后遗留）、
  右栏资产与对话的项目跟随、跨书内容串扰点。复现案例待公子补充后修。
- **上下文占用显示已按模型动态取值**（v0.8.6/0.8.7：deepseek-v4 全系/MiniMax-M3=1M，
  M2.7=200K 保守；读 concierge 当前模型实时变化）——此条已闭环，仅存档。

## 四、实施顺序建议（Codex 接手）

1. R1 对抗循环（核心质量件，动 useAutoNovel 的 grill 两处+新增 loop 驱动）
2. R3 伏笔计划表（schema+灌台账，与明暗线期 3 天然同批）
3. R2 待决问题出口（依附 R1 循环产物）
4. R4 口径明文（小）
5. 明暗线期 3（对账交汇点核销+真书实测）时一并验证 R1-R3
