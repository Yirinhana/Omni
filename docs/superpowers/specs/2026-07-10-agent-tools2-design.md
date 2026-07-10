# 砚秋工具扩展二期：操作日志 + 导出/导航/读章/记忆 + 会话归档

日期：2026-07-10

## 背景

砚秋（concierge agent，`useAgentChat.ts`）目前有 16 个 action，均通过 `executeAction` 执行、
以纯文本 note 消息回填 observation。用户提出五项扩展，均已给出精确接口。本设计只补落地细节，
不重新论证需求。

## 1. 工具操作日志

`ChatMessage` 加：

```ts
tool?: { name: string; status: 'ok' | 'rejected' | 'error'; detail: string }
```

`executeAction` 外包一层 `runToolAndLog`：
- 正常返回 → `status: 'ok'`，`detail` = observation 文本（或固定摘要）
- 抛异常 → 捕获，`status: 'error'`，`detail` = `e?.message || String(e)`
- 现有的二次确认类工具（`cancel_pipeline`、`delete_book`）视为已正常执行（进入待确认态本身就是执行结果），记 `'ok'`
- `validateAction` 校验失败（走 `runAgentTurn` 里已有的 problems 分支）不产生工具日志——那一层根本没调用 `executeAction`，维持现状

note 消息的 `text` 字段不变（仍是 observation，供下一轮 history 用）；`tool` 字段是纯附加信息，供 UI 渲染。

## 2. 新工具

| 工具 | args | 行为 |
|---|---|---|
| `export_book` | `{ id? }` | 无 id 导出当前书；有 id 从 `library_index.json` 找归档条目，读 `entry.file` 解析章节。文本格式照抄 `NovelReader.vue::doExport` 的 single 模式（标题+统计+逐章）。落盘走 `exportTextFile('《title》.txt', text)`，桌面相对路径。observation 报绝对路径 |
| `navigate_view` | `{ view }`，白名单 `reader/refinery/health/config/settings` | dispatch `novgen:navigate`（`detail: view`）；`App.vue` onMounted 监听 → `router.push('/' + view)` |
| `read_chapter` | `{ number }`（1-based） | 从 `auto().state.value.chapters` 按 `index === number-1` 取，`content` 截前 1500 字回填 observation，`followUp: true`。越界返回错误 observation，无 followUp |
| `remember` | `{ text }` | `addMemory` 写入当前 profile，去重 |
| `forget` | `{ id }` | `removeMemory` |
| `switch_profile` | `{ profile }` | `switchProfile`，不存在则新建空档案 |

## 3. `src/utils/agentMemory.ts`（纯函数 + vitest，风格照抄 `agentSkills.ts`）

```ts
export interface MemoryEntry { id: string; text: string; createdAt: string }
export interface MemoryStore { activeProfile: string; profiles: Record<string, MemoryEntry[]> }
export function createEntry(text: string): MemoryEntry
export function addMemory(store, profile, text): MemoryStore   // 不可变，同 profile 内 text 相同则不重复加
export function removeMemory(store, profile, id): MemoryStore
export function formatMemoryForPrompt(store): string   // 只格式化 activeProfile，块头【东家档案（长期记忆）】，空数组返回 ''
export function switchProfile(store, profile): MemoryStore
```

落盘 `agent_memory.json`，`loadChatState` 加载，默认 `{ activeProfile: 'default', profiles: { default: [] } }`。
`currentDigest()` 拼接 `formatMemoryForPrompt(memoryStore.value)`。

## 4. 新对话

`startNewConversation()`：当前 `{ messages, historySummary }` 写入
`agent_chat_archive_<时间戳>.json`（`writeSharedFile`），随后清空 `messages`/`historySummary`、`persistChat()`。
不 push 欢迎语。

`App.vue::startNewBook()` 不变（继续 `router.push('/') + dispatch novgen:new-book`）。
`AgentStudio.vue::handleNewBookEvent` 改为直接 `chat.startNewConversation()`，不再调用会发消息的
`startNewBook()`（原 `startNewBook` local fn 与"新书"按钮的 click 处理器保留原行为不变，因为那是
用户主动点按钮想聊新书，不是自动新会话；只有窗口/侧栏派发的 `novgen:new-book` 事件走归档清空）。

`useAgentChat()` 导出新增 `startNewConversation`、`memoryStore`（readonly）。

## 5. Prompt

`concierge.ts` 工具表加 6 条，措辞对齐现有风格；引导原则加一句：公子透露长期偏好时主动 remember，
不必征得同意，reply 里自然带过。

## 范围外

- 不做记忆的 UI 展示面板（只读 API 导出，UI 消费留待下一轮）
- 不改动确认哨兵机制本身
