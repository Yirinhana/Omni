# 方案C：群聊式演绎工厂重构方案

**项目**：Omni-Factory-UI 演绎工厂
**版本**：v0.3.0（Plan C 最终版）
**日期**：2026-05-13
**基准版本**：v0.1.0-backup-before-plan-c（已备份到 Git）

---

## 一、问题分析与需求确认

### 1.1 核心问题

| 问题 | 描述 | 影响 |
|------|------|------|
| **重置 Bug** | 点击重置后，演绎日志中仍存在旧数据 | 无法真正从头开始 |
| **不是「演绎」** | 当前是「流水线」，先生想要的是「群聊式演绎」 | 用户体验差 |
| **缺少监制** | 演员演绎过程中可能出现质量问题 | 无人把关 |
| **缺少自愈** | Agent 断连/API 超时时无法自动恢复 | 无法自动化 |

### 1.2 先生的核心需求（最终确认）

**群聊式演绎**：
- 演员根据剧情需要动态上场/下场
- 总导演像导演一样调度指挥
- 角色可以插话、抢话
- 演绎日志是群聊风格

**自愈能力**：
- 后台运行，不需要守在旁边
- Agent 失败时全局暂停，无限重试
- 恢复后回滚失败发言，替换正确内容

**监制保障**：
- 总导演专注调度
- 监制专注质量评估，决定是否重来

---

## 二、当前系统分析

### 2.1 当前架构

**DirectorControl.vue**（3015 行）：
```
startProduction() → 线性流程
├── directorParseScenes() 解析场景
├── directorCreateInitialCharacters() 创建角色
├── directorNarrate() 旁白
├── callActor('actor_a') 演员A演绎
├── callActor('actor_b') 演员B演绎
├── directorJudgeProgress() 总导演判定
└── loop: next_event / next_scene / continue
```

**特点**：
- 固定顺序：旁白→演员A→演员B→判定→循环
- 角色固定分配（Actor_A / Actor_B）
- 总导演像评判员，打分并决定下一步

### 2.2 当前问题根因

1. **重置 Bug**：`loadOutlineFromScriptFactory()` 第 646-648 行会自动调用 `loadProductionState()` 恢复旧状态
2. **线性执行**：所有角色按固定顺序演绎，没有动态调度
3. **总导演角色错位**：应该是调度员，不是评判员
4. **无自愈机制**：Agent 失败时整个流程中断
5. **无监制评估**：无人评估演绎质量

---

## 三、三角色分工设计

### 3.1 三角色架构

```
┌─────────────────────────────────────────────────────────────┐
│                    三角色分工                               │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  【总导演】调度员                                           │
│  ├── 决定谁上场、什么时候上场                               │
│  ├── 监听群聊，判断剧情进展                                 │
│  ├── 干预打断，调度新角色                                   │
│  └── 安排角色离场                                          │
│                                                             │
│  【监制】评判员                                             │
│  ├── 每 2-3 轮评估一次演绎质量                              │
│  ├── 质量达标 → 通知继续                                   │
│  ├── 质量不达标 → 指定重来                                 │
│  └── 严重问题 → 中断演绎                                    │
│                                                             │
│  【自愈系统】保障员                                          │
│  ├── 状态追踪：idle/busy/disconnected                      │
│  ├── 无限重试：直到成功                                     │
│  ├── 全局暂停：某个 Agent 失败时暂停整个演绎                │
│  ├── 回滚恢复：失败发言回滚，恢复后正确内容替代             │
│  └── 后台运行：无需守在旁边                                 │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### 3.2 监制职责（Auditor_Prime）

**评估时机**：每 2-3 轮演绎后评估一次（不需要每个事件都评判）

**评估维度**：
- 角色一致性：演员是否保持角色设定
- 剧情合理性：情节是否符合剧本逻辑
- 文学性：语言表达是否流畅优美
- 完整性：事件是否完整表达

**评估结果**：
| 评分 | 处理 |
|------|------|
| ≥ 90 分 | 质量达标，通知总导演继续下一轮 |
| 80-89 分 | 轻微问题，总导演调整后继续 |
| < 80 分 | 严重问题，指定角色重来 |
| < 60 分 | 中断演绎，通知先生人工介入 |

---

## 四、自愈系统设计

### 4.1 核心设计

| 项目 | 值 | 说明 |
|------|-----|------|
| 最大并发 | **2**（Actor_A + Actor_B） | 旁白不占并发名额 |
| 重试次数 | **无限** | 无时间边界，直到成功 |
| 重试间隔 | 递增 | 2s → 4s → 8s → 16s（指数退避） |
| 暂停粒度 | **全局** | 整个演绎暂停 |
| 恢复条件 | **Agent 成功** | 失败者成功后自动继续 |
| 后台运行 | ✅ | 无需改，先生可以离开 |

### 4.2 失败时的行为

| 当前场景 | 失败时的处理 |
|---------|------------|
| **A 和 B 同时在说话** | B 说完当前这条 → 停止生成新内容 → 系统暂停等待 A |
| **只有 A 在说话** | 直接暂停 → 等待 A 恢复 |
| **只有 B 在说话** | 直接暂停 → 等待 B 恢复 |

### 4.3 恢复处理

```
T1: Actor_A: "你好..." ✅
T2: Actor_B: "见到你很高兴" ✅
T3: Actor_A: "我也..." ❌ 失败（回滚）
    → B 说完当前这条
    → 系统暂停，等待 A 恢复
T4: Actor_A: "我也很高兴认识你" ✅（替代 T3 的内容）
    → T3 的"我也..."已被移除
T5: 继续 → Actor_B 回应...
```

### 4.4 自愈状态机

```
productionStatus:
  - 'idle'       // 空闲
  - 'running'    // 运行中
  - 'paused'     // 暂停（等待某个 Agent 恢复）
  - 'stopped'    // 停止

pausedReason?: string      // "等待 Actor_A 恢复"
waitingForAgent?: string  // 正在等待的 Agent
concurrentAgents: string[] // 当前并发的 Agent 列表
```

### 4.5 无限重试实现

```typescript
// 无限重试，直到成功或用户手动停止
async function callAgentWithRetry(
  agent: string,
  prompt: string,
  options?: { maxRetries?: number; timeout?: number }
): Promise<string> {
  let attempt = 0
  let delay = 2000  // 初始 2 秒

  while (true) {
    try {
      const result = await invokeStream(agent, { messages: [{ role: 'user', content: prompt }] })
      return result  // 成功，返回结果
    } catch (error) {
      attempt++
      writeDebugLog(`[${agent}] 调用失败，尝试 #${attempt}，${delay/1000}s 后重试...`)
      
      // 等待后再重试
      await sleep(delay)
      
      // 指数退避，最大 5 分钟
      delay = Math.min(delay * 2, 300000)
    }
  }
}
```

### 4.6 全局暂停与恢复

```typescript
// 处理 Agent 失败
async function handleAgentFailure(agent: string, failedMessageId: string) {
  // 1. 记录失败信息
  productionStatus.value = 'paused'
  pausedReason.value = `等待 ${agent} 恢复`
  waitingForAgent.value = agent

  // 2. 等待其他并发 Agent 完成
  await waitForOtherAgentsToFinish()

  // 3. 显示暂停状态
  writeDebugLog(`⚠️ 全局暂停：${pausedReason.value}`)

  // 4. 无限重试失败的 Agent
  while (true) {
    try {
      const correctContent = await callAgentWithRetry(agent, retryPrompt)
      
      // 5. 成功后回滚并替换
      const idx = dialogueLog.value.findIndex(m => m.id === failedMessageId)
      if (idx !== -1) {
        dialogueLog.value[idx].content = correctContent
      } else {
        // 如果消息已被移除，添加新消息
        dialogueLog.value.push({
          id: crypto.randomUUID(),
          speaker: getActorName(agent),
          type: 'dialogue',
          content: correctContent,
          timestamp: getTimestamp()
        })
      }

      // 6. 恢复演绎
      productionStatus.value = 'running'
      pausedReason.value = ''
      waitingForAgent.value = ''
      writeDebugLog(`✅ ${agent} 已恢复，继续演绎`)
      
      break
    } catch (e) {
      // 继续重试...
      await sleep(5000)
    }
  }
}
```

---

## 五、新架构设计

### 5.1 核心概念

#### 5.1.1 角色状态机

```
角色状态：
- offstage（未登场）：角色在幕后，未参与演绎
- waiting（等待）：角色已上场，等待发言机会
- speaking（发言中）：角色正在群聊中发言
- reacting（反应中）：角色对他人发言做出反应
- exited（离场）：角色演绎完成，暂时离场
```

#### 5.1.2 总导演调度模式

```
总导演职责（不再是评判）：
1. 监听群聊：观察演员发言，判断剧情进展
2. 调度上场：根据剧情需要，决定谁上场发言
3. 干预打断：剧情需要时，打断当前发言，调度新角色
4. 添加角色：剧情需要时，创建新角色并调度上场
5. 结束场景：判断场景何时完成，安排角色离场

总导演发言示例：
- 「🎬 林黛玉上场」— 调度角色
- 「📝 旁白：气氛变得紧张」— 添加旁白
- 「🎭 贾宝玉离场」— 角色离场
```

#### 5.1.3 群聊演绎模式

```
群聊结构：
┌─────────────────────────────────────────┐
│ 💬 演绎群聊                              │
├─────────────────────────────────────────┤
│ [总导演]: 🎬 林黛玉上场，请开始你的表演    │
│ [林黛玉]: "宝哥哥，你又来了..."          │
│ [贾宝玉]: "妹妹，我..."                 │
│ [林黛玉]: "闭嘴！"                      │
│ [旁白]: 气氛骤然紧张                    │
│ [总导演]: ⏸️ 让薛宝钗也上场              │
│ [薛宝钗]: "两位何必如此..."             │
└─────────────────────────────────────────┘
```

### 5.2 总体流程

```
1. 总导演分析剧本
   ↓
2. 总导演调度首批角色上场（最多 2 个）
   ↓
3. 角色并发发言（流式输出到群聊）
   ↓
4. 某角色发言完成或失败
   ↓
   ├── 成功 → 总导演决定下一步调度
   ├── 失败（单个）→ 直接暂停，无限重试
   ├── 失败（并发）→ 等待其他完成，然后暂停
   └── 监制评估（每 2-3 轮一次）
   ↓
5. 场景完成 → 角色离场 → 进入下一场景
```

### 5.3 数据结构设计

```typescript
interface ProductionState {
  status: 'idle' | 'running' | 'paused' | 'stopped'
  pausedReason?: string       // "等待 Actor_A 恢复"
  waitingForAgent?: string   // 正在等待的 Agent
  concurrentAgents: string[]  // 当前并发的 Agent 列表
  failedMessageId?: string    // 失败的消息 ID（用于回滚）
  retryCount: number          // 当前重试次数
  retryDelay: number          // 当前重试间隔
}

interface Character {
  id: string
  name: string
  role: '主角' | '配角' | '龙套'
  avatar: string
  actor: 'actor_a' | 'actor_b'  // 分配的 Agent
  profile: string
  status: 'offstage' | 'waiting' | 'speaking' | 'reacting' | 'exited'
  onstageAt?: string
  exitedAt?: string
}

interface ChatMessage {
  id: string
  speaker: string
  speakerRole: string
  avatar: string
  content: string
  type: 'dispatch' | 'dialogue' | 'narrator' | 'system'
  timestamp: string
  sceneTitle?: string
  eventIndex?: number
  streaming?: boolean
  partialContent?: string
}

interface DirectorDispatch {
  action: 'onstage' | 'offstage' | 'narrate' | 'interrupt' | 'add_char'
  target?: string
  content?: string
  reason?: string
  actorOrder?: string[]
}
```

---

## 六、UI 设计

### 6.1 布局设计

```
┌─────────────────────────────────────────────────────────────────┐
│ 🎬 演绎工厂 · 总导演群聊调度                    [暂停] [恢复] [停止]│
├────────────┬─────────────────────────────────────┬───────────────┤
│ 👥 角色列表 │ 💬 群聊演绎区                       │ 📊 总导演面板 │
│            │                                     │               │
│ ┌────────┐ │ [总导演]: 林黛玉请上场              │ 当前场景：...  │
│ │林黛玉  │ │ [林黛玉]: "宝哥哥..."              │ 进度：3/10    │
│ │status: │ │ [贾宝玉]: "妹妹，我..."            │               │
│ │speaking│ │ [林黛玉]: "闭嘴！"                │ [🎭 调度面板]  │
│ └────────┘ │ [旁白]: 气氛骤然紧张               │ - 林黛玉 上场 │
│ ┌────────┐ │                                     │ - 贾宝玉 上场 │
│ │贾宝玉  │ │                                     │ - [旁白]      │
│ │status: │ │                                     │               │
│ │waiting │ │                                     │ [⏹️ 暂停]    │
│ └────────┘ │                                     │ [📝 结束场景] │
│            │                                     │               │
├────────────┴─────────────────────────────────────┴───────────────┤
│ 📋 当前场景 · 事件进度 · [状态: 运行中 / 暂停等待 Actor_A 恢复] │
│ [████████████████░░░░░] 事件 5/10                               │
└─────────────────────────────────────────────────────────────────┘
```

### 6.2 状态指示

**角色状态**：
- 🟢 speaking：当前正在发言（绿色高亮）
- 🟡 waiting：等待发言（黄色）
- ⚪ offstage：未登场（灰色）
- 🔴 exited：已离场（红色）

**全局状态**：
- 🟢 running：演绎进行中
- 🟡 paused：暂停（等待某个 Agent 恢复）
- 🔴 stopped：已停止

### 6.3 暂停时的 UI

```
┌─────────────────────────────────────────────────────────────────┐
│ ⚠️ 全局暂停                                                      │
├─────────────────────────────────────────────────────────────────┤
│ 原因：等待 Actor_A 恢复                                          │
│ 重试次数：15 次                                                  │
│ 间隔：4s → 8s → 16s → ...                                       │
│                                                             [停止]│
└─────────────────────────────────────────────────────────────────┘
```

---

## 七、重构步骤

### 阶段1：修复重置 Bug（紧急）

```
├── 修改 startProduction()：强制清空状态
├── 修改 loadOutlineFromScriptFactory()：不自动恢复
└── 验证重置功能
```

### 阶段2：实现自愈系统

```
├── 新增 ProductionState 数据结构
├── 实现 callAgentWithRetry() 无限重试
├── 实现 handleAgentFailure() 全局暂停
├── 实现 handleAgentSuccess() 回滚替换
├── 测试自愈流程
```

### 阶段3：重构事件循环

```
├── 新增 directorDispatchLoop() 函数
├── 重写 startProduction() 主循环
├── 实现角色动态上场/下场
├── 实现最多 2 个并发
├── 实现暂停行为（按场景）
└── 测试演绎流程
```

### 阶段4：实现监制机制

```
├── 新增 supervisorCheck() 监制评估
├── 每 2-3 轮调用一次
├── 评分 < 80 时触发重来
└── 测试监制功能
```

### 阶段5：UI 重构

```
├── 重写群聊视图模板
├── 实现流式输出显示
├── 实现角色状态指示
├── 实现总导演调度面板
├── 实现暂停/恢复/停止控制
└── 测试 UI 交互
```

### 阶段6：测试与调优

```
├── 完整流程测试
├── Bug 修复
├── 性能优化
└── 用户体验调优
```

---

## 八、关键函数设计

### 8.1 核心事件循环

```typescript
// 群聊式演绎循环
async function directorDispatchLoop(scene: Scene) {
  while (!directorSceneComplete(scene)) {
    // 检查是否暂停
    if (productionStatus.value === 'paused') {
      await waitForRecovery()
    }

    // 总导演分析当前状态，决定调度
    const dispatch = await directorPlanNext(scene)
    
    // 执行调度指令
    await executeDispatch(dispatch)
  }
}

// 调度指令执行
async function executeDispatch(dispatch: DirectorDispatch) {
  switch (dispatch.action) {
    case 'onstage':
      await bringCharacterOnstage(dispatch.target)
      break
    case 'narrate':
      await addNarrator(dispatch.content)
      break
    case 'interrupt':
      await interruptCurrentSpeech()
      await bringCharacterOnstage(dispatch.target)
      break
    case 'offstage':
      await exitCharacter(dispatch.target)
      break
  }
}
```

### 8.2 角色动态上场

```typescript
// 角色上场（支持最多 2 个并发）
async function bringCharacterOnstage(charName: string) {
  const char = characters.value.find(c => c.name === charName)
  if (!char) return

  // 检查并发数量
  const current = productionState.value.concurrentAgents
  if (current.length >= 2) {
    // 等待有空位
    await waitForConcurrentSlot()
  }

  // 更新状态
  char.status = 'speaking'
  productionState.value.concurrentAgents.push(char.actor)

  // 添加调度消息到群聊
  addChatMessage({
    speaker: '总导演',
    type: 'dispatch',
    content: `🎬 ${char.name} 上场，请开始你的表演`
  })

  // 角色发言（带重试）
  const messageId = crypto.randomUUID()
  try {
    const dialogue = await callAgentWithRetry(char.actor, buildPrompt(char))
    addChatMessage({
      id: messageId,
      speaker: char.name,
      type: 'dialogue',
      content: dialogue
    })
  } catch (error) {
    // 失败处理
    await handleAgentFailure(char.actor, messageId)
  }

  // 发言结束
  char.status = 'waiting'
  productionState.value.concurrentAgents = 
    productionState.value.concurrentAgents.filter(a => a !== char.actor)
}
```

### 8.3 无限重试调用

```typescript
async function callAgentWithRetry(agent: string, prompt: string): Promise<string> {
  let delay = 2000
  productionState.value.retryCount = 0

  while (true) {
    try {
      productionState.value.retryCount++
      writeDebugLog(`[${agent}] 调用尝试 #${productionState.value.retryCount}...`)
      
      const result = await invokeStream(agent, {
        messages: [{ role: 'user', content: prompt }]
      })
      
      writeDebugLog(`[${agent}] 成功`)
      return result
    } catch (error) {
      writeDebugLog(`[${agent}] 失败，${delay/1000}s 后重试...`)
      await sleep(delay)
      delay = Math.min(delay * 2, 300000)  // 指数退避，最大 5 分钟
    }
  }
}
```

### 8.4 全局暂停与恢复

```typescript
async function handleAgentFailure(agent: string, messageId: string) {
  // 1. 设置暂停状态
  productionStatus.value = 'paused'
  pausedReason.value = `等待 ${getAgentDisplayName(agent)} 恢复`
  waitingForAgent.value = agent
  failedMessageId.value = messageId

  // 2. 等待其他并发角色完成
  await waitForConcurrentAgentsToFinish()

  // 3. 无限重试直到成功
  while (true) {
    try {
      const correctContent = await callAgentWithRetry(agent, retryPrompt)
      
      // 4. 回滚并替换
      const idx = dialogueLog.value.findIndex(m => m.id === messageId)
      if (idx !== -1) {
        dialogueLog.value[idx].content = correctContent
        dialogueLog.value[idx].streaming = false
      } else {
        // 如果消息已被移除，添加新消息
        dialogueLog.value.push({
          id: crypto.randomUUID(),
          speaker: getAgentDisplayName(agent),
          type: 'dialogue',
          content: correctContent,
          timestamp: getTimestamp()
        })
      }

      // 5. 恢复演绎
      productionStatus.value = 'running'
      pausedReason.value = ''
      waitingForAgent.value = ''
      failedMessageId.value = ''
      writeDebugLog(`✅ ${agent} 已恢复，继续演绎`)
      
      break
    } catch (e) {
      // 继续重试
      await sleep(5000)
    }
  }
}
```

---

## 九、测试计划

### 9.1 自愈测试

```
1. Agent 失败时系统暂停
2. 无限重试直到成功
3. 成功后正确内容替换失败内容
4. 演绎继续
```

### 9.2 并发测试

```
1. A 和 B 同时发言，其中一个失败
2. 另一个继续完成
3. 系统暂停等待失败者
4. 失败者恢复后继续
```

### 9.3 重置测试

```
1. 点击重置后所有状态清空
2. 点击开始演绎 → 全新开始
```

---

## 十、验收标准

| 标准 | 描述 |
|------|------|
| ✅ 重置功能正常 | 点击重置后，演绎日志清空 |
| ✅ 群聊式演绎 | 角色在群聊中实时发言 |
| ✅ 总导演调度 | 总导演决定谁上场、谁下场 |
| ✅ 动态角色管理 | 角色状态实时更新 |
| ✅ 流式输出 | 角色发言时实时显示 |
| ✅ 无限重试 | Agent 失败后无限重试直到成功 |
| ✅ 全局暂停 | 某 Agent 失败时全局暂停 |
| ✅ 回滚恢复 | 失败发言被正确内容替换 |
| ✅ 监制评估 | 每 2-3 轮评估一次质量 |
| ✅ 后台运行 | 无需守在旁边 |

---

## 十一、Git 备份信息

**备份标签**：`v0.1.0-backup-before-plan-c`
**当前标签**：`v0.2.0-plan-c-self-healing`（将在更新方案后创建）

**回退方法**：
```bash
git checkout v0.1.0-backup-before-plan-c
```

---

## 十二、状态

**已完成**：
- ✅ Git 备份：`v0.1.0-backup-before-plan-c`

**进行中**：
- ⬜ 更新方案文档
- ⬜ Git commit 备份新方案

**待执行**：
- ⬜ 阶段1：修复重置 Bug
- ⬜ 阶段2：实现自愈系统
- ⬜ 阶段3：重构事件循环
- ⬜ 阶段4：实现监制机制
- ⬜ 阶段5：UI 重构
- ⬜ 阶段6：测试与调优