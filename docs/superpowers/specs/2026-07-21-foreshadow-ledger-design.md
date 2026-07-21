# 分层记忆 · 伏笔台账设计（foreshadow ledger）

> 日期：2026-07-21
> 状态：设计定稿，待实现。定位：长篇连贯性的第一公民层——800 章不崩靠记忆结构，
> 不靠审查仪仗。本层与 canon（权威设定）/ world_state（世界状态）/ 章节摘要 / 本书档案并列。

## 1. 数据模型

每书一份 `foreshadow.json`（共享工作区，atomic_write）：

```ts
interface ForeshadowEntry {
  id: string                    // fs-<timestamp>-<rand>
  text: string                  // 伏笔内容一句话（"林晚的钥匙每天重新长锈"）
  plantedChapter: number        // 埋设章（1-based）
  plannedPayoff?: string        // 计划兑现区间（"第 4-6 章" / "卷二末"），可空
  status: 'open' | 'paid' | 'dropped'
  payoffChapter?: number        // 兑现章
  createdAt: string
  paidAt?: string
}
```

## 2. 生命周期

- **登记**：两条路——①砚秋在里程碑审阅/对话中识别到伏笔（或公子点名"这里埋了一手"），
  调 `foreshadow_add` 登记；②公子直接吩咐"记住这个伏笔"。v1 不做史官正文自动提取
  （LLM 提取不可靠，后续再议），登记义务写在砚秋的工作规程里。
- **注入**：史官写每章时，prompt 带【未兑现伏笔】块——open 状态的全部条目（plantedChapter、
  text、plannedPayoff），长篇防"埋了就忘"。兑现窗口临近（当前章进入 plannedPayoff 区间）
  的条目置顶标注。
- **兑现**：`foreshadow_payoff`（id + 章号）→ status=paid，注入块不再出现。
- **废弃**：`foreshadow_drop`（id）→ status=dropped（留痕不删，防误杀后无从追查）。

## 3. 砚秋工具（五处同步）

| 工具 | args | 语义 |
|---|---|---|
| `foreshadow_add` | `{ text, plannedPayoff? }` | 登记一条伏笔（plantedChapter=当前章数） |
| `foreshadow_payoff` | `{ id, chapter }` | 标记兑现 |
| `foreshadow_drop` | `{ id }` | 标记废弃 |

open 列表进 status digest（砚秋每轮可见，id 供 payoff/drop 用）。人话名：记下伏笔/兑现伏笔/废弃伏笔。

## 4. 与其他层的关系

- canon 管"是什么"（权威设定），伏笔台账管"还没兑现什么"（叙事债务）。
- 卷间汇报（buildVolumeReport）追加未兑现伏笔清单，卷末是天然的兑现检查点。
- 兑现检查进收敛律：plannedPayoff 过期未兑现 → 卷间停靠时砚秋必须显式处理（兑现/延期/废弃），
  不许无声烂尾——这是"草蛇灰线，伏脉千里"的结构化保障。

## 5. v1 边界

- 不做正文自动提取伏笔（登记靠砚秋/公子）；不做跨书伏笔；dropped 不做恢复（可后续加）。
- 管线（useAutoNovel）与侍从链路共用同一台账文件，谁也不私有。
