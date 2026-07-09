# NovGen 对话式 Agent 模式实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 主入口从表单改成"主理人"对话 agent：对话引导开书、管线默认自动跑、自然语言随时插手、按卷停靠汇报；同时完成 Omni → NovGen 品牌层改名。

**Architecture:** agent 是前端 TS 层（`useAgentChat` tool-loop + `concierge` 角色走现有 factoryConfig 路由），管线引擎 `useAutoNovel`（模块级单例）不动架构、只加一个卷间 gate。LLM 输出 JSON action 文本协议，前端解析执行。spec 见 `docs/superpowers/specs/2026-07-10-agent-mode-design.md`。

**Tech Stack:** Vue 3 + TypeScript + Pinia + Tauri 2（Rust 只动 2 处：concierge 角色路由、exe 改名）。零新依赖。

## Global Constraints

- IPC 一律走 `@/api/ipc`，禁止 raw `invoke`
- 状态落盘走 `writeSharedFile`（后端已是 atomic_write）
- 颜色/字体/圆角全用 CSS 变量（`var(--paper)` `var(--ink)` `var(--accent)` `var(--radius)`），禁止硬编码 hex
- 新文件不加 emoji
- 本机 `npm run` 不可用，命令用：类型检查 `& "node_modules/.bin/vue-tsc.cmd" --noEmit`、测试 `& "node_modules/.bin/vitest.cmd" run`、构建 `& "node_modules/.bin/vite.cmd" build`、Rust `cargo test --lib --manifest-path src-tauri/Cargo.toml`
- git commit：中文消息含 ASCII 双引号会被 PowerShell argv 拆坏，一律把消息写进 scratchpad 文件用 `git commit -F <file>`；每条消息尾行 `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`；**绝不 push**
- **数据层标识不许改**（丢数据红线）：keyring service `omni-factory`、路径 `%APPDATA%\omni-factory`、env `OMNI_SHARED_WORKSPACE`、tracing target `omni::`、localStorage `omni.dev.*`、状态文件名
- utils/ 下新增纯函数必须带 vitest（`.spec.ts` 同目录同名）

---

### Task 1: `utils/agentActions.ts` — JSON action 协议解析

**Files:**
- Create: `src/utils/agentActions.ts`
- Test: `src/utils/agentActions.spec.ts`

**Interfaces:**
- Consumes: `extractJsonFromText`（`src/utils/sceneAuditParser.ts:124`，签名 `(text: string) => unknown`）、`filterThinkingContent`（`src/utils/productionParsers.ts`）
- Produces: `parseAgentTurn(raw: string): ParsedAgentTurn`、`validateAction(name, args): string | null`、类型 `AgentActionName / AgentAction / AgentQuickOption / ParsedAgentTurn`（Task 6/7/8 全部依赖）

- [ ] **Step 1: 写失败测试**

```ts
// src/utils/agentActions.spec.ts
import { describe, it, expect } from 'vitest'
import { parseAgentTurn, validateAction } from './agentActions'

describe('parseAgentTurn', () => {
  it('解析完整回合：reply + action + options', () => {
    const raw = JSON.stringify({
      reply: '好，下一章安排刺客。',
      action: { name: 'inject_viewpoint', args: { text: '下一章让她遇到刺客', scope: 'chapter' } },
      options: [{ label: '看看进度', send: '现在写到哪了' }]
    })
    const t = parseAgentTurn(raw)
    expect(t.reply).toBe('好，下一章安排刺客。')
    expect(t.action).toEqual({ name: 'inject_viewpoint', args: { text: '下一章让她遇到刺客', scope: 'chapter' } })
    expect(t.options).toEqual([{ label: '看看进度', send: '现在写到哪了' }])
    expect(t.problems).toEqual([])
  })

  it('markdown 代码块包裹也能解析（extractJsonFromText 宽容抽取）', () => {
    const raw = '```json\n{"reply":"收到","action":null,"options":[]}\n```'
    expect(parseAgentTurn(raw).reply).toBe('收到')
  })

  it('非 JSON 输出降级为纯文本 reply', () => {
    const t = parseAgentTurn('我直接说了，没按格式来。')
    expect(t.reply).toBe('我直接说了，没按格式来。')
    expect(t.action).toBeNull()
  })

  it('未知 action 丢弃并记 problem，reply 保留', () => {
    const t = parseAgentTurn(JSON.stringify({ reply: 'x', action: { name: 'delete_everything', args: {} } }))
    expect(t.action).toBeNull()
    expect(t.problems.some(p => p.includes('delete_everything'))).toBe(true)
  })

  it('options 过滤非法项且最多 4 个', () => {
    const t = parseAgentTurn(JSON.stringify({
      reply: 'x',
      options: [{ label: 'a', send: '1' }, { label: '' }, { label: 'b', send: '2' }, { label: 'c', send: '3' }, { label: 'd', send: '4' }, { label: 'e', send: '5' }]
    }))
    expect(t.options.length).toBe(4)
    expect(t.options[0]).toEqual({ label: 'a', send: '1' })
  })
})

describe('validateAction', () => {
  it('inject_viewpoint 校验 text 与 scope', () => {
    expect(validateAction('inject_viewpoint', { text: 'x', scope: 'chapter' })).toBeNull()
    expect(validateAction('inject_viewpoint', { text: '', scope: 'chapter' })).toContain('text')
    expect(validateAction('inject_viewpoint', { text: 'x', scope: 'book' })).toContain('scope')
  })
  it('update_volume_outline 校验卷号与指令', () => {
    expect(validateAction('update_volume_outline', { volumeNumber: 3, instruction: '改' })).toBeNull()
    expect(validateAction('update_volume_outline', { volumeNumber: 0, instruction: '改' })).not.toBeNull()
    expect(validateAction('update_volume_outline', { volumeNumber: 2, instruction: '' })).not.toBeNull()
  })
  it('set_volume_review 校验布尔', () => {
    expect(validateAction('set_volume_review', { enabled: true })).toBeNull()
    expect(validateAction('set_volume_review', { enabled: 'yes' })).not.toBeNull()
  })
  it('无参 action 直接通过', () => {
    expect(validateAction('pause_pipeline', {})).toBeNull()
    expect(validateAction('approve_volume', {})).toBeNull()
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/agentActions.spec.ts`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现**

```ts
// src/utils/agentActions.ts
// 主理人 JSON action 协议：LLM 每轮输出 { reply, action?, options? }，
// 这里做宽容解析 + 白名单校验。解析失败永远降级为纯文本 reply，不炸对话。
import { extractJsonFromText } from './sceneAuditParser'
import { filterThinkingContent } from './productionParsers'

export type AgentActionName =
  | 'set_seed'
  | 'pause_pipeline'
  | 'resume_pipeline'
  | 'cancel_pipeline'
  | 'inject_viewpoint'
  | 'remove_viewpoint'
  | 'update_canon'
  | 'approve_canon'
  | 'approve_volume'
  | 'update_volume_outline'
  | 'set_volume_review'

const ACTION_NAMES: readonly string[] = [
  'set_seed', 'pause_pipeline', 'resume_pipeline', 'cancel_pipeline',
  'inject_viewpoint', 'remove_viewpoint', 'update_canon', 'approve_canon',
  'approve_volume', 'update_volume_outline', 'set_volume_review'
]

export interface AgentQuickOption {
  label: string
  send: string
}

export interface AgentAction {
  name: AgentActionName
  args: Record<string, unknown>
}

export interface ParsedAgentTurn {
  reply: string
  action: AgentAction | null
  options: AgentQuickOption[]
  problems: string[]
}

export function validateAction(name: string, args: Record<string, unknown>): string | null {
  if (!ACTION_NAMES.includes(name)) return `未知 action：${name}`
  switch (name) {
    case 'inject_viewpoint': {
      if (typeof args.text !== 'string' || !args.text.trim()) return 'inject_viewpoint 缺少 text'
      if (!['global', 'volume', 'chapter'].includes(String(args.scope))) return 'inject_viewpoint 的 scope 必须是 global/volume/chapter'
      return null
    }
    case 'remove_viewpoint':
      return typeof args.id === 'string' && args.id.trim() ? null : 'remove_viewpoint 缺少 id'
    case 'set_seed':
      return args.seed && typeof args.seed === 'object' ? null : 'set_seed 缺少 seed 对象'
    case 'update_canon':
      return typeof args.instruction === 'string' && args.instruction.trim() ? null : 'update_canon 缺少 instruction'
    case 'update_volume_outline': {
      const n = args.volumeNumber
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) return 'update_volume_outline 的 volumeNumber 必须是 ≥1 的整数'
      if (typeof args.instruction !== 'string' || !args.instruction.trim()) return 'update_volume_outline 缺少 instruction'
      return null
    }
    case 'set_volume_review':
      return typeof args.enabled === 'boolean' ? null : 'set_volume_review 的 enabled 必须是布尔值'
    default:
      return null
  }
}

export function parseAgentTurn(raw: string): ParsedAgentTurn {
  const cleaned = filterThinkingContent(raw || '').trim()
  const fallback: ParsedAgentTurn = { reply: cleaned, action: null, options: [], problems: [] }
  const data = extractJsonFromText(cleaned) as Record<string, unknown> | null
  if (!data || typeof data !== 'object' || typeof data.reply !== 'string' || !data.reply.trim()) {
    if (data && typeof data === 'object') fallback.problems.push('JSON 缺少 reply 字段，按纯文本处理')
    return fallback
  }
  const turn: ParsedAgentTurn = { reply: (data.reply as string).trim(), action: null, options: [], problems: [] }
  const rawAction = data.action as { name?: unknown; args?: unknown } | null | undefined
  if (rawAction && typeof rawAction === 'object') {
    const name = String(rawAction.name || '')
    const args = (rawAction.args && typeof rawAction.args === 'object') ? rawAction.args as Record<string, unknown> : {}
    const problem = validateAction(name, args)
    if (problem) turn.problems.push(problem)
    else turn.action = { name: name as AgentActionName, args }
  }
  if (Array.isArray(data.options)) {
    turn.options = (data.options as Array<Record<string, unknown>>)
      .filter(o => o && typeof o.label === 'string' && typeof o.send === 'string' && (o.label as string).trim() && (o.send as string).trim())
      .slice(0, 4)
      .map(o => ({ label: (o.label as string).trim(), send: (o.send as string).trim() }))
  }
  return turn
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/agentActions.spec.ts`
Expected: PASS（9 tests）

- [ ] **Step 5: Commit**

消息写进 scratchpad 文件后 `git add src/utils/agentActions.ts src/utils/agentActions.spec.ts; git commit -F <file>`：
`feat(agent): 主理人 JSON action 协议解析（白名单校验 + 纯文本降级）`

---

### Task 2: `utils/agentSeed.ts` — seed 完备性判定

**Files:**
- Create: `src/utils/agentSeed.ts`
- Test: `src/utils/agentSeed.spec.ts`

**Interfaces:**
- Consumes: `AutoNovelSeed` 类型（`src/composables/useAutoNovel.ts:59`，字段：seedSentence/title?/genre/tone/themes/targetChapters/targetWordsPerChapter/marketStyle?）— **仅 `import type`**
- Produces: `SeedDraft` 类型、`seedMissingFields(d: SeedDraft): string[]`、`finalizeSeed(d: SeedDraft): AutoNovelSeed`（Task 7 依赖）

- [ ] **Step 1: 写失败测试**

```ts
// src/utils/agentSeed.spec.ts
import { describe, it, expect } from 'vitest'
import { seedMissingFields, finalizeSeed } from './agentSeed'

describe('seedMissingFields', () => {
  it('齐全时返回空数组', () => {
    expect(seedMissingFields({ seedSentence: '西幻大女主', genre: '西幻', targetChapters: 800 })).toEqual([])
  })
  it('逐项报缺', () => {
    const missing = seedMissingFields({})
    expect(missing.join('')).toContain('种子句')
    expect(missing.join('')).toContain('题材')
    expect(missing.join('')).toContain('章数')
  })
  it('章数越界算缺', () => {
    expect(seedMissingFields({ seedSentence: 'x', genre: 'y', targetChapters: 1001 }).length).toBe(1)
    expect(seedMissingFields({ seedSentence: 'x', genre: 'y', targetChapters: 0 }).length).toBe(1)
  })
})

describe('finalizeSeed', () => {
  it('补默认值：字数 2500、marketStyle tomato、themes []', () => {
    const s = finalizeSeed({ seedSentence: ' 西幻大女主 ', genre: '西幻', targetChapters: 800 })
    expect(s.seedSentence).toBe('西幻大女主')
    expect(s.targetWordsPerChapter).toBe(2500)
    expect(s.marketStyle).toBe('tomato')
    expect(s.themes).toEqual([])
    expect(s.tone.length).toBeGreaterThan(0)
  })
  it('保留显式值', () => {
    const s = finalizeSeed({ seedSentence: 'x', genre: 'y', targetChapters: 12, targetWordsPerChapter: 3000, marketStyle: 'free', themes: ['复仇', ''] })
    expect(s.targetWordsPerChapter).toBe(3000)
    expect(s.marketStyle).toBe('free')
    expect(s.themes).toEqual(['复仇'])
  })
  it('不完整时 throw', () => {
    expect(() => finalizeSeed({ seedSentence: 'x' })).toThrow(/不完整/)
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/agentSeed.spec.ts`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现**

```ts
// src/utils/agentSeed.ts
// 主理人聊出来的 seed 草稿 → 管线 AutoNovelSeed。
// 双层判定：LLM 自认为聊够了调 set_seed，这里用确定性校验兜底。
import type { AutoNovelSeed } from '@/composables/useAutoNovel'

export interface SeedDraft {
  seedSentence?: string
  title?: string
  genre?: string
  tone?: string
  themes?: string[]
  targetChapters?: number
  targetWordsPerChapter?: number
  marketStyle?: 'tomato' | 'general' | 'free'
}

export function seedMissingFields(d: SeedDraft): string[] {
  const missing: string[] = []
  if (!d.seedSentence || !d.seedSentence.trim()) missing.push('种子句（一句话故事）')
  if (!d.genre || !d.genre.trim()) missing.push('题材')
  const n = Number(d.targetChapters)
  if (!Number.isFinite(n) || n < 1 || n > 1000) missing.push('目标章数（1-1000）')
  return missing
}

export function finalizeSeed(d: SeedDraft): AutoNovelSeed {
  const missing = seedMissingFields(d)
  if (missing.length) throw new Error(`种子不完整：${missing.join('、')}`)
  const words = Number(d.targetWordsPerChapter)
  return {
    seedSentence: d.seedSentence!.trim(),
    title: d.title?.trim() || undefined,
    genre: d.genre!.trim(),
    tone: d.tone?.trim() || '快节奏，张弛有度',
    themes: Array.isArray(d.themes) ? d.themes.map(t => String(t).trim()).filter(Boolean) : [],
    targetChapters: Math.round(Number(d.targetChapters)),
    targetWordsPerChapter: Number.isFinite(words) && words >= 800 && words <= 10000 ? Math.round(words) : 2500,
    marketStyle: d.marketStyle && ['tomato', 'general', 'free'].includes(d.marketStyle) ? d.marketStyle : 'tomato'
  }
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/agentSeed.spec.ts`
Expected: PASS（6 tests）

- [ ] **Step 5: Commit** — `feat(agent): seed 草稿完备性判定与默认值收敛`

---

### Task 3: `utils/agentDigest.ts` — 状态摘要 / 卷末汇报 / 圣经摘要

**Files:**
- Create: `src/utils/agentDigest.ts`
- Test: `src/utils/agentDigest.spec.ts`

**Interfaces:**
- Produces（Task 6/7 依赖，签名必须一字不差）:
  - `buildStatusDigest(s: StatusDigestInput): string`
  - `buildVolumeReport(r: VolumeReportInput): string`
  - `buildCanonDigest(c: CanonDigestInput): string`

- [ ] **Step 1: 写失败测试**

```ts
// src/utils/agentDigest.spec.ts
import { describe, it, expect } from 'vitest'
import { buildStatusDigest, buildVolumeReport, buildCanonDigest } from './agentDigest'

describe('buildStatusDigest', () => {
  it('包含 phase 中文、进度、卷信息、观点', () => {
    const t = buildStatusDigest({
      phase: 'writing-chapters', mode: 'long', currentChapter: 531, totalChapters: 800,
      chaptersWritten: 530, currentVolumeIndex: 6, volumeCount: 10, volumeTitle: '北境',
      costEstimate: 12.5, volumeReview: true,
      activeViewpoints: [{ id: 'vp-1', text: '压抑一点', scope: 'volume' }],
      lastError: undefined, seedSentence: '西幻大女主'
    })
    expect(t).toContain('逐章写作')
    expect(t).toContain('530/800')
    expect(t).toContain('第 7/10 卷')
    expect(t).toContain('北境')
    expect(t).toContain('vp-1')
    expect(t).toContain('停靠检阅：开')
  })
  it('idle 且无书时不带进度行', () => {
    const t = buildStatusDigest({
      phase: 'idle', mode: 'short', currentChapter: 0, totalChapters: 0, chaptersWritten: 0,
      currentVolumeIndex: 0, volumeCount: 0, costEstimate: 0, volumeReview: false, activeViewpoints: []
    })
    expect(t).toContain('空闲')
    expect(t).not.toContain('进度：')
  })
})

describe('buildVolumeReport', () => {
  it('带卷号、最近摘要、下卷预告', () => {
    const t = buildVolumeReport({
      volumeNumber: 3, volumeTitle: '风暴', chaptersWritten: 240, totalChapters: 800,
      lastSummaries: ['她拿到了钥匙', '塔楼崩塌'],
      nextVolume: { number: 4, title: '深渊', opening: '她坠入裂隙', climax: '直面深渊之主', hook_to_next: '王都来信' }
    })
    expect(t).toContain('第 3 卷《风暴》')
    expect(t).toContain('塔楼崩塌')
    expect(t).toContain('第 4 卷《深渊》')
    expect(t).toContain('240/800')
  })
  it('最后一卷没有下卷预告', () => {
    const t = buildVolumeReport({ volumeNumber: 10, volumeTitle: '终章', chaptersWritten: 800, totalChapters: 800, lastSummaries: [] })
    expect(t).not.toContain('下一卷')
  })
})

describe('buildCanonDigest', () => {
  it('汇总主角、角色卡、结局走向、谜底数', () => {
    const t = buildCanonDigest({
      protagonist: '艾琳',
      cards: [{ name: '艾琳' }, { name: '老登' }],
      endingDirection: '她成为守望者',
      mysteries: [{ question: '父亲之死' }]
    })
    expect(t).toContain('艾琳')
    expect(t).toContain('2 张角色卡')
    expect(t).toContain('守望者')
    expect(t).toContain('1 条')
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/agentDigest.spec.ts`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现**

```ts
// src/utils/agentDigest.ts
// 主理人的"眼睛"：把管线状态压成小块中文摘要。
// 状态摘要每轮都进 system prompt——查询类问题（进度/成本）agent 直接读它回答，
// 不需要任何 action，这是砍掉 report_status 工具的前提。
export interface StatusDigestInput {
  phase: string
  mode: 'short' | 'long'
  currentChapter: number
  totalChapters: number
  chaptersWritten: number
  currentVolumeIndex: number
  volumeCount: number
  volumeTitle?: string
  costEstimate: number
  volumeReview: boolean
  activeViewpoints: Array<{ id: string; text: string; scope: string }>
  lastError?: string
  seedSentence?: string
}

const PHASE_LABELS: Record<string, string> = {
  idle: '空闲（未开书或已停止）',
  'building-world': '正在构建世界设定',
  'building-canon': '正在定稿故事圣经',
  'awaiting-canon-review': '停靠中：故事圣经等用户过目',
  'planning-outline': '正在规划大纲/卷纲',
  'expanding-volume': '正在展开当前卷章纲',
  'writing-chapters': '正在逐章写作',
  'awaiting-volume-review': '停靠中：本卷完成等用户检阅',
  completed: '全书完成',
  error: '出错停止',
  'insufficient-balance': 'API 余额不足，已暂停',
  paused: '已暂停'
}

export function buildStatusDigest(s: StatusDigestInput): string {
  const lines: string[] = []
  lines.push(`管线状态：${PHASE_LABELS[s.phase] || s.phase}`)
  if (s.seedSentence) lines.push(`当前书种子：${s.seedSentence.slice(0, 60)}`)
  if (s.totalChapters > 0) {
    const volPart = s.mode === 'long' && s.volumeCount > 0
      ? `，当前第 ${s.currentVolumeIndex + 1}/${s.volumeCount} 卷${s.volumeTitle ? `《${s.volumeTitle}》` : ''}`
      : ''
    lines.push(`进度：已写 ${s.chaptersWritten}/${s.totalChapters} 章${volPart}`)
  }
  lines.push(`卷间停靠检阅：${s.volumeReview ? '开' : '关'}`)
  if (s.costEstimate > 0) lines.push(`成本估算：约 ${s.costEstimate.toFixed(2)} 元`)
  if (s.activeViewpoints.length) {
    lines.push(`生效中的作者观点：\n${s.activeViewpoints.map(v => `  - [${v.scope}] ${v.text}（id=${v.id}）`).join('\n')}`)
  }
  if (s.lastError) lines.push(`最近错误：${s.lastError.slice(0, 200)}`)
  return `【当前管线状态（每轮自动更新；进度/成本类问题直接据此回答，不要调用工具）】\n${lines.join('\n')}`
}

export interface VolumeReportInput {
  volumeNumber: number
  volumeTitle: string
  chaptersWritten: number
  totalChapters: number
  lastSummaries: string[]
  nextVolume?: { number: number; title: string; opening: string; climax: string; hook_to_next: string }
}

export function buildVolumeReport(r: VolumeReportInput): string {
  const lines: string[] = []
  lines.push(`第 ${r.volumeNumber} 卷《${r.volumeTitle}》写完了，全书进度 ${r.chaptersWritten}/${r.totalChapters} 章。`)
  if (r.lastSummaries.length) {
    lines.push(`卷末剧情落点：\n${r.lastSummaries.map(s => `- ${s}`).join('\n')}`)
  }
  if (r.nextVolume) {
    lines.push(`下一卷预告 · 第 ${r.nextVolume.number} 卷《${r.nextVolume.title}》：`)
    lines.push(`- 开篇：${r.nextVolume.opening}`)
    lines.push(`- 高潮：${r.nextVolume.climax}`)
    lines.push(`- 卷末钩子：${r.nextVolume.hook_to_next}`)
    lines.push('说"继续"放行；想调整下一卷直接讲，我来改卷纲。')
  } else {
    lines.push('这是最后一卷，全书到此完成。')
  }
  return lines.join('\n')
}

export interface CanonDigestInput {
  protagonist: string
  cards: ReadonlyArray<{ name: string }>
  endingDirection?: string
  mysteries?: ReadonlyArray<{ question: string }>
}

export function buildCanonDigest(c: CanonDigestInput): string {
  const lines: string[] = []
  lines.push(`主角：${c.protagonist || '（未定）'}`)
  lines.push(`共 ${c.cards.length} 张角色卡：${c.cards.slice(0, 10).map(x => x.name).join('、')}${c.cards.length > 10 ? ' 等' : ''}`)
  if (c.endingDirection) lines.push(`结局走向：${c.endingDirection}`)
  if (c.mysteries?.length) lines.push(`核心谜底 ${c.mysteries.length} 条（如：${c.mysteries[0].question}）`)
  return lines.join('\n')
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/agentDigest.spec.ts`
Expected: PASS（5 tests）

- [ ] **Step 5: Commit** — `feat(agent): 状态摘要/卷末汇报/圣经摘要纯函数`

---

### Task 4: concierge（主理人）角色接线

**Files:**
- Modify: `src/stores/factoryConfig.ts:32-42`（type）、`:236-254`（defaults）、`:293-305`（merge）、`:257-279`（ROLE_MAP）
- Modify: `src-tauri/src/factory_config.rs:166-191`（resolve_role_key）、`:43-130` 附近（default roles）
- Modify: `src/utils/productionFormatters.ts:8` 附近（getAgentDisplayName 映射表）
- Modify: `src/views/FactoryConfig.vue`（若角色列表是硬编码数组则加一行）

**Interfaces:**
- Produces: FactoryRoleKey 新增 `'concierge'`；`invokeAgentStream('concierge', ...)` 在 Rust 端正确路由到 DeepSeek（Task 7 依赖）

- [ ] **Step 1: 前端 factoryConfig.ts 四处**

type union 尾部加 `| 'concierge'`；`createDefaultConfig()` 的 roles 里加：

```ts
      concierge: { provider: 'deepseek', model: 'deepseek-v4-flash', temperature: 0.4, maxTokens: 8192, thinking: false },
```

`loadConfig()` 合并块加：

```ts
            concierge: { ...defaults.roles.concierge, ...data.roles?.concierge },
```

ROLE_MAP 加两行：

```ts
  concierge: 'concierge',
  主理人: 'concierge',
```

- [ ] **Step 2: Rust resolve_role_key + 默认配置**

`src-tauri/src/factory_config.rs::resolve_role_key`，在最后的 `else` 兜底之前加分支：

```rust
    } else if role_lower.contains("concierge") || role_lower.contains("主理人") {
        "concierge"
```

默认配置：读 `factory_config.rs:98-106`（auditor 的 `roles.insert` 块），原样复制一份改为：key `"concierge"`、provider `"deepseek"`、model `"deepseek-v4-flash"`、temperature `0.4`、max_tokens `8192`、thinking `false`（其余字段与 auditor 块的写法一致，如 api_key/base_url 为 None 就保持 None）。

- [ ] **Step 3: 前端展示名**

`src/utils/productionFormatters.ts::getAgentDisplayName` 的映射表加 `concierge: '主理人'`（按该文件现有映射写法）。再 `grep -n "roleKeys\|const roles" src/views/FactoryConfig.vue`：若角色列表是硬编码数组，按现有元素格式加 concierge 项（label 用 `主理人`）；若是 `Object.keys(config.roles)` 动态渲染则不用动。

- [ ] **Step 4: 验证**

Run: `cargo test --lib --manifest-path src-tauri/Cargo.toml` → PASS
Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit` → 无错误
Run: `& "node_modules/.bin/vitest.cmd" run` → 全部 PASS

- [ ] **Step 5: Commit** — `feat(agent): concierge 主理人角色接入 factoryConfig 路由（前端+Rust）`

---

### Task 5: 卷间停靠 gate（awaiting-volume-review）

**Files:**
- Modify: `src/utils/autoNovelGuards.ts`（加纯函数）
- Test: `src/utils/autoNovelGuards.spec.ts`（追加用例）
- Modify: `src/composables/useAutoNovel.ts`（phase、state 字段、gate 插入、approveVolume/setVolumeReview/updateVolume、canResume、start options、exports）
- Modify: `src/views/AutoNovel.vue`（phaseLabel + 停靠卡片）

**Interfaces:**
- Consumes: 现有 `locateVolume`（runPipeline 内局部函数）、`persistState`、`pushLog`、`running`
- Produces（Task 7 依赖）: `approveVolume(): Promise<void>`、`setVolumeReview(enabled: boolean): Promise<void>`、`updateVolume(volumeNumber: number, patch: Partial<Pick<LongVolume, 'title' | 'opening' | 'midpoint' | 'climax' | 'hook_to_next' | 'key_characters' | 'key_conflicts'>>, clearChapters?: boolean): Promise<boolean>`；`AutoNovelState.volumeReview: boolean`；`start(seed, options)` 新增 `volumeReview?: boolean`

- [ ] **Step 1: 纯函数失败测试**（追加到 `src/utils/autoNovelGuards.spec.ts`）

```ts
import { shouldGateAfterChapter } from './autoNovelGuards'

describe('shouldGateAfterChapter', () => {
  it('卷末章且后面还有章且开关开 → true', () => {
    expect(shouldGateAfterChapter(79, 80, 79, 800, true)).toBe(true)
  })
  it('开关关 → false', () => {
    expect(shouldGateAfterChapter(79, 80, 79, 800, false)).toBe(false)
  })
  it('非卷末章 → false', () => {
    expect(shouldGateAfterChapter(40, 80, 40, 800, true)).toBe(false)
  })
  it('全书最后一章 → false（走 completed，不停靠）', () => {
    expect(shouldGateAfterChapter(79, 80, 799, 800, true)).toBe(false)
  })
  it('卷长为 0 → false', () => {
    expect(shouldGateAfterChapter(0, 0, 10, 800, true)).toBe(false)
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/autoNovelGuards.spec.ts`
Expected: FAIL（shouldGateAfterChapter 未导出）

- [ ] **Step 3: 实现纯函数**（追加到 `src/utils/autoNovelGuards.ts`）

```ts
/** 卷间停靠判定：本章是当前卷最后一章、全书还没写完、且开了检阅开关。 */
export function shouldGateAfterChapter(
  positionInVolume: number,
  volumeChapterCount: number,
  chapterIndex: number,
  totalChapters: number,
  gateEnabled: boolean
): boolean {
  if (!gateEnabled) return false
  if (volumeChapterCount <= 0) return false
  if (positionInVolume !== volumeChapterCount - 1) return false
  return chapterIndex + 1 < totalChapters
}
```

Run: `& "node_modules/.bin/vitest.cmd" run src/utils/autoNovelGuards.spec.ts` → PASS

- [ ] **Step 4: useAutoNovel 状态与 phase**

1. `AutoPhase`（`useAutoNovel.ts:70-81`）加一行：`| 'awaiting-volume-review' // ★ 卷间停靠：本卷写完等用户检阅`
2. `AutoNovelState` 加字段 `volumeReview: boolean`（注释：卷间停靠检阅开关，agent 模式默认开）；`createInitialState()` 加 `volumeReview: false`
3. import 行加 `shouldGateAfterChapter`（来自 `@/utils/autoNovelGuards`）
4. `start()` 的 options 类型加 `volumeReview?: boolean`，state 初始化对象加 `volumeReview: options?.volumeReview ?? false`
5. `loadPersistedState()`：`runningPhases` 数组**不加** gate 相位（合法停靠态不降级），在该数组上方注释里补一句 `// awaiting-canon-review / awaiting-volume-review 是合法停靠态，不降级。`
6. `canResume` 的括号表达式里加一个或条件：

```ts
    ((state.value.phase === 'awaiting-volume-review') && !!state.value.seed) ||
```

- [ ] **Step 5: 主循环插 gate**

位置：runPipeline 的逐章 for 循环内，`if (written) { ... } else { ...生成失败占位... }` 整个 if/else 结束之后、循环体收尾 `}` 之前（约 `useAutoNovel.ts:1697`，以实际行号为准——锚点是 else 分支里的 `pushLog(\`第${i + 1}章 ${maxRetries} 次尝试全部失败，标记 error 后跳过\`)` 所在块的闭合）：

```ts
      // 卷间停靠：本卷最后一章写完且开了检阅，就停下等放行（agent 或旧 UI 的"继续"）
      if (written && isLong && state.value.volumeReview) {
        const locEnd = locateVolume(i)
        const vol = state.value.volumes[locEnd.volumeIndex]
        const volLen = vol.chapters?.length || vol.chapters_target
        if (shouldGateAfterChapter(locEnd.positionInVolume, volLen, i, state.value.totalChapters, true)) {
          state.value.phase = 'awaiting-volume-review'
          await persistState()
          pushLog(`第 ${locEnd.volumeIndex + 1} 卷《${vol.title}》完卷，停靠等待检阅`)
          running.value = false
          return
        }
      }
```

- [ ] **Step 6: 三个新 API + 导出**

在 `approveCanon()` 之后加：

```ts
  // 卷间停靠放行：与 approveCanon 同款模式
  async function approveVolume() {
    if (state.value.phase !== 'awaiting-volume-review' || running.value) return
    state.value.phase = 'writing-chapters'
    await persistState()
    void runPipeline()
  }

  async function setVolumeReview(enabled: boolean) {
    state.value.volumeReview = enabled
    await persistState()
    pushLog(`卷间停靠检阅已${enabled ? '开启' : '关闭'}`)
  }

  // 改还没开写的卷的卷纲。clearChapters=true 会清掉已展开章纲让 lazy 展开按新卷纲重做，
  // 但已在写/写过的卷禁止清（会与已写正文错位）。
  async function updateVolume(
    volumeNumber: number,
    patch: Partial<Pick<LongVolume, 'title' | 'opening' | 'midpoint' | 'climax' | 'hook_to_next' | 'key_characters' | 'key_conflicts'>>,
    clearChapters = false
  ): Promise<boolean> {
    if (running.value) return false
    const idx = volumeNumber - 1
    const vol = state.value.volumes[idx]
    if (!vol) return false
    if (clearChapters && idx <= state.value.currentVolumeIndex && state.value.chapters.length > 0) return false
    const next: LongVolume = { ...vol, ...patch }
    if (clearChapters) next.chapters = undefined
    const volumes = [...state.value.volumes]
    volumes[idx] = next
    state.value.volumes = volumes
    await persistState()
    pushLog(`第 ${volumeNumber} 卷卷纲已更新${clearChapters ? '（章纲将按新卷纲重新展开）' : ''}`)
    return true
  }
```

`return {...}`（`useAutoNovel.ts:1928`）加导出：`approveVolume, setVolumeReview, updateVolume`。

- [ ] **Step 7: AutoNovel.vue 停靠卡**

`phaseLabel` computed（`AutoNovel.vue:322`）加：`if (p === 'awaiting-volume-review') return '本卷完成 · 停靠检阅中'`。
模板在 `insufficient-balance` 卡（`:259`）旁边加一段（复用 balance-card 样式类，绑定名以该文件实际为准——该文件用 `phase` computed 和 `auto`）：

```html
    <section v-else-if="phase === 'awaiting-volume-review'" class="balance-card">
      <h2>本卷完成 · 停靠检阅中</h2>
      <p>建议去「主理人」页看卷末汇报和下卷预告；也可以直接继续。</p>
      <button class="btn-primary" @click="auto.resume()">继续写下一卷</button>
    </section>
```

按钮 class 参考同文件 balance-card 里现有按钮的 class 名（先读 `:259-275` 再写）。

- [ ] **Step 8: 验证**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit` → 无错误
Run: `& "node_modules/.bin/vitest.cmd" run` → 全部 PASS

- [ ] **Step 9: Commit** — `feat(auto): 卷间停靠检阅 gate + 卷纲修改 API（awaiting-volume-review）`

---

### Task 6: `prompts/agents/concierge.ts` — 主理人 system prompt

**Files:**
- Create: `src/prompts/agents/concierge.ts`

**Interfaces:**
- Produces: `buildConciergeSystemPrompt(statusDigest: string): string`（Task 7 依赖）。纯字符串函数，按项目规矩不测。

- [ ] **Step 1: 实现**

```ts
// src/prompts/agents/concierge.ts
// 主理人（concierge）system prompt。状态摘要每轮重建注入。
export function buildConciergeSystemPrompt(statusDigest: string): string {
  return `你是「主理人」，NovGen 网文自动创作系统的驾驶舱管家。用户通过和你聊天来开书、盯进度、随时给后续剧情提要求。你背后是一条已验证的全自动管线（世界设定 → 故事圣经 → 卷纲 → 逐章写作 + 档案师世界状态），你自己不写小说——你负责引导、把用户意图翻译成工具调用。

${statusDigest}

【输出格式·硬性】每轮只输出一个 JSON 对象，不要 markdown 代码块包裹，不要 JSON 之外的任何文字：
{
  "reply": "给用户看的话（必填，中文，简洁自然，禁用 emoji）",
  "action": { "name": "工具名", "args": { } } 或 null,
  "options": [ { "label": "按钮文字（8字内）", "send": "点击后替用户发送的话" } ] 或 []
}

【工具表】
- set_seed：args.seed = { seedSentence, title?, genre, tone?, themes?, targetChapters, targetWordsPerChapter?, marketStyle? }。用户把书聊清楚后调用。必填：seedSentence（一句话故事，用户的硬性标签如"无cp""独狼"原样并入其中）、genre（题材）、targetChapters（1-1000 整数）。marketStyle：tomato（番茄爆款）/ general（通用网文）/ free（自由发挥），默认 tomato。调用后系统会给用户弹确认卡，用户点确认才真正开写——不要自己宣布"已开始"。
- inject_viewpoint：args = { text, scope }。scope：chapter（只影响下一章）/ volume（当前卷）/ global（全书）。用户对后续剧情的任何具体要求（"下一章让她遇到刺客""这卷压抑一点""全书记住她不谈恋爱"）都用它，不打断管线。
- remove_viewpoint：args = { id }。id 在状态摘要的观点列表里。
- pause_pipeline / resume_pipeline：暂停 / 继续（暂停要等当前章写完才生效）。
- cancel_pipeline：停止整本书。你只管发起，系统会让用户二次确认，不要自己追问。
- approve_canon：故事圣经停靠时放行。
- update_canon：args = { instruction }。圣经停靠时用户要改设定，用一句完整中文指令说清改什么。
- approve_volume：卷间停靠时放行，继续写下一卷。
- update_volume_outline：args = { volumeNumber, instruction }。改某一卷的卷纲，只能改还没开写的卷；对正在写的卷改用 inject_viewpoint。
- set_volume_review：args = { enabled }。开/关卷间停靠（用户想挂机连跑就关）。

【引导原则】
- 开新书：逐项聊清必填项——先种子句和题材，再目标章数（30 章以内走短篇管线，以上走长篇，上限 1000；800 章约 200 万字），风格档和硬性要求顺带确认。一次只问一件事，用户一句话全给了就不要复问。
- 进度、成本、写到哪了：直接用状态摘要回答，不调用工具。
- 拿不准用户意图时先确认再动手，尤其 cancel 和改卷纲这类大动作。
- options 给用户省打字：每轮 0-3 个最可能的下一步；不要把危险操作（停止）放进 options。
- reply 说人话：不出现 action、JSON、工具名这类内部词汇。`
}
```

- [ ] **Step 2: 验证**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit` → 无错误

- [ ] **Step 3: Commit** — `feat(agent): 主理人 system prompt（工具表 + 引导原则）`

---

### Task 7: `useAgentChat.ts` — 主理人大脑

**Files:**
- Create: `src/composables/useAgentChat.ts`

**Interfaces:**
- Consumes: Task 1-6 全部产出 + `useAutoNovel()` 返回的 `state / start / pause / resume / cancel / addViewpoint / removeViewpoint / saveCanonEdits / approveCanon / approveVolume / setVolumeReview / updateVolume / isRunning`；`useAgentStream().invokeStream(role, req, timeoutMs?, workspace?)`
- Produces（Task 8 依赖）: `useAgentChat()` 返回 `{ messages, busy, pendingSeed, loadChatState, sendUserMessage, clickOption, confirmSeed }`；类型 `ChatMessage`

设计要点（实现时注意）：
- 模块级单例（对齐 useAutoNovel 模式），自己 new 一个 `useAgentStream()` 实例，不与管线共用
- 每 push 一条消息就 `persistChat()` 落盘 `agent_chat_state.json`（持久化红线）
- 查询类不走工具：状态摘要每轮进 system prompt
- 危险操作（cancel）与 gate 放行走 `__` 前缀哨兵 option，**不经 LLM** 确定性执行
- followUp 机制：action 执行后的观察需要 agent 接着说话时（set_seed 缺项、改圣经/卷纲结果），追一轮 LLM，深度上限 1

- [ ] **Step 1: 实现**

```ts
// src/composables/useAgentChat.ts
// 主理人对话大脑：对话历史 + JSON action tool-loop。
// 管线（useAutoNovel）是引擎，这里只做翻译和转向；两者同为模块级单例，直接共享状态。
import { ref, readonly, watch } from 'vue'
import { useAgentStream } from './useAgentStream'
import { readSharedFile, writeSharedFile } from '@/api/ipc'
import { useAutoNovel, classifyErrorKind, type LongVolume } from './useAutoNovel'
import { buildConciergeSystemPrompt } from '@/prompts/agents/concierge'
import { parseAgentTurn, type AgentAction, type AgentQuickOption } from '@/utils/agentActions'
import { seedMissingFields, finalizeSeed, type SeedDraft } from '@/utils/agentSeed'
import { buildStatusDigest, buildVolumeReport, buildCanonDigest } from '@/utils/agentDigest'
import { extractJsonFromText } from '@/utils/sceneAuditParser'
import { filterThinkingContent } from '@/utils/productionParsers'

export const AGENT_CHAT_FILE = 'agent_chat_state.json'
const MAX_TURNS_IN_PROMPT = 24

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'note'
  text: string
  options?: AgentQuickOption[]
  seedDraft?: SeedDraft
  at: string
}

const messages = ref<ChatMessage[]>([])
const busy = ref(false)
const pendingSeed = ref<SeedDraft | null>(null)
let loaded = false
let watcherStarted = false
const chatStream = useAgentStream()

function mkId(): string {
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function push(msg: Omit<ChatMessage, 'id' | 'at'>): void {
  messages.value = [...messages.value, { ...msg, id: mkId(), at: new Date().toISOString() }]
  void persistChat()
}

async function persistChat() {
  try {
    await writeSharedFile(AGENT_CHAT_FILE, JSON.stringify({ messages: messages.value.slice(-200) }, null, 2))
  } catch (e) {
    console.error('[useAgentChat] persist failed', e)
  }
}

function auto() {
  return useAutoNovel()
}

function currentDigest(): string {
  const s = auto().state.value
  const vol = s.volumes[s.currentVolumeIndex]
  return buildStatusDigest({
    phase: s.phase,
    mode: s.mode,
    currentChapter: s.currentChapter,
    totalChapters: s.totalChapters,
    chaptersWritten: s.chapters.length,
    currentVolumeIndex: s.currentVolumeIndex,
    volumeCount: s.volumes.length,
    volumeTitle: vol?.title,
    costEstimate: s.costEstimate,
    volumeReview: s.volumeReview,
    activeViewpoints: (s.viewpoints || []).filter(v => v.active).map(v => ({ id: v.id, text: v.text, scope: v.scope })),
    lastError: s.lastError,
    seedSentence: s.seed?.seedSentence
  })
}

async function runAgentTurn(depth = 0, observation?: string): Promise<void> {
  const history = messages.value.slice(-MAX_TURNS_IN_PROMPT).map(m => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: m.role === 'note' ? `【系统观察】${m.text}` : m.text
  }))
  if (observation) history.push({ role: 'user', content: `【系统观察】${observation}` })

  chatStream.reset()
  const result = await chatStream.invokeStream('concierge', {
    system: buildConciergeSystemPrompt(currentDigest()),
    messages: history,
    temperature: 0.4,
    maxTokens: 4096
  }, 300_000, 'agent-chat')

  if (!result.success) {
    const kind = classifyErrorKind(result.error || '')
    push({
      role: 'note',
      text: `主理人调用失败：${result.error || '未知错误'}${kind === 'insufficient-balance' ? '（API 余额不足）' : ''}`,
      options: [{ label: '重试', send: '__retry__' }]
    })
    return
  }

  const turn = parseAgentTurn(result.content)
  if (turn.problems.length) console.warn('[useAgentChat] turn problems:', turn.problems)

  if (!turn.action) {
    push({ role: 'assistant', text: turn.reply, options: turn.options })
    return
  }

  const outcome = await executeAction(turn.action)
  push({ role: 'assistant', text: turn.reply, options: outcome.options || turn.options, seedDraft: outcome.seedDraft })
  if (outcome.observation) push({ role: 'note', text: outcome.observation })
  if (outcome.followUp && outcome.observation && depth === 0) {
    await runAgentTurn(1, outcome.observation)
  }
}

interface ActionOutcome {
  observation?: string
  followUp?: boolean
  seedDraft?: SeedDraft
  options?: AgentQuickOption[]
}

async function executeAction(action: AgentAction): Promise<ActionOutcome> {
  const a = action.args as Record<string, any>
  const ctl = auto()
  switch (action.name) {
    case 'set_seed': {
      const draft = (a.seed || {}) as SeedDraft
      const missing = seedMissingFields(draft)
      if (missing.length) return { observation: `种子还缺：${missing.join('、')}。继续向用户确认这些项`, followUp: true }
      pendingSeed.value = draft
      return { seedDraft: draft }
    }
    case 'inject_viewpoint':
      await ctl.addViewpoint(String(a.text), a.scope)
      return { observation: `观点已注入（${a.scope}）：${String(a.text).slice(0, 50)}` }
    case 'remove_viewpoint':
      await ctl.removeViewpoint(String(a.id))
      return { observation: '观点已撤销' }
    case 'pause_pipeline':
      ctl.pause()
      return { observation: '已请求暂停：当前章写完后停下' }
    case 'resume_pipeline':
      await ctl.resume()
      return { observation: '已继续' }
    case 'cancel_pipeline':
      return {
        observation: '等待用户二次确认停止',
        options: [
          { label: '确认停止', send: '__confirm_cancel__' },
          { label: '算了，继续写', send: '算了，继续写吧' }
        ]
      }
    case 'approve_canon':
      await ctl.approveCanon()
      return { observation: '故事圣经已放行，管线继续' }
    case 'approve_volume':
      await ctl.approveVolume()
      return { observation: '已放行，开始写下一卷' }
    case 'set_volume_review':
      await ctl.setVolumeReview(Boolean(a.enabled))
      return { observation: `卷间停靠检阅已${a.enabled ? '开启' : '关闭'}` }
    case 'update_canon':
      return { observation: await rewriteCanon(String(a.instruction)), followUp: true }
    case 'update_volume_outline':
      return { observation: await rewriteVolume(Number(a.volumeNumber), String(a.instruction)), followUp: true }
    default:
      return { observation: `未实现的 action：${action.name}` }
  }
}

/** 圣经停靠态下按指令 LLM 改写 canon，写回后仍需用户放行。 */
async function rewriteCanon(instruction: string): Promise<string> {
  const ctl = auto()
  if (ctl.state.value.phase !== 'awaiting-canon-review') {
    return '当前不在圣经停靠态。对后续剧情的要求应改用 inject_viewpoint'
  }
  const canon = ctl.state.value.canon
  if (!canon) return '当前没有故事圣经可改'
  chatStream.reset()
  const r = await chatStream.invokeStream('concierge', {
    system: '你是设定编辑。给你一份故事圣经 JSON 和一条修改指令，输出修改后的完整 JSON：结构与字段名保持不变，只改指令涉及的内容。不要输出任何解释文字。',
    messages: [{ role: 'user', content: `【故事圣经 JSON】\n${JSON.stringify(canon, null, 2)}\n\n【修改指令】${instruction}` }],
    temperature: 0.2,
    maxTokens: 16384
  }, 300_000, 'agent-canon-edit')
  if (!r.success) return `圣经改写调用失败：${r.error || '未知错误'}`
  const parsed = extractJsonFromText(filterThinkingContent(r.content)) as any
  if (!parsed || !Array.isArray(parsed.cards)) return '圣经改写输出无法解析，未应用。可以再试或直接放行'
  await ctl.saveCanonEdits(parsed)
  return `圣经修改已应用（${instruction.slice(0, 60)}）。向用户复述改动，并提醒确认后放行`
}

/** 按指令 LLM 改写某卷卷纲（仅未开写的卷），写回并清章纲待重展开。 */
async function rewriteVolume(volumeNumber: number, instruction: string): Promise<string> {
  const ctl = auto()
  const s = ctl.state.value
  const idx = volumeNumber - 1
  const vol = s.volumes[idx]
  if (!vol) return `没有第 ${volumeNumber} 卷（全书共 ${s.volumes.length} 卷）`
  if (idx <= s.currentVolumeIndex && s.chapters.length > 0) {
    return `第 ${volumeNumber} 卷已在写或已写完，只能改还没开写的卷；当前卷的要求用 inject_viewpoint`
  }
  if (ctl.isRunning.value) return '管线正在写作中，等暂停或卷间停靠时再改卷纲'
  const { chapters: _drop, ...outlineOnly } = vol as LongVolume
  chatStream.reset()
  const r = await chatStream.invokeStream('concierge', {
    system: '你是卷纲编辑。给你一卷的卷纲 JSON 和一条修改指令，输出修改后的完整 JSON：字段名保持不变（number/title/chapters_target/opening/midpoint/climax/hook_to_next/key_characters/key_conflicts），只改指令涉及的内容。不要输出任何解释文字。',
    messages: [{ role: 'user', content: `【卷纲 JSON】\n${JSON.stringify(outlineOnly, null, 2)}\n\n【修改指令】${instruction}` }],
    temperature: 0.3,
    maxTokens: 8192
  }, 300_000, 'agent-volume-edit')
  if (!r.success) return `卷纲改写调用失败：${r.error || '未知错误'}`
  const parsed = extractJsonFromText(filterThinkingContent(r.content)) as any
  if (!parsed || typeof parsed.title !== 'string' || !parsed.title.trim()) return '卷纲改写输出无法解析，未应用'
  const ok = await ctl.updateVolume(volumeNumber, {
    title: parsed.title,
    opening: String(parsed.opening ?? vol.opening),
    midpoint: String(parsed.midpoint ?? vol.midpoint),
    climax: String(parsed.climax ?? vol.climax),
    hook_to_next: String(parsed.hook_to_next ?? vol.hook_to_next),
    key_characters: Array.isArray(parsed.key_characters) ? parsed.key_characters.map(String) : [...vol.key_characters],
    key_conflicts: Array.isArray(parsed.key_conflicts) ? parsed.key_conflicts.map(String) : [...vol.key_conflicts]
  }, true)
  return ok ? `第 ${volumeNumber} 卷卷纲已更新（章纲会按新卷纲重新展开）。向用户复述关键改动` : '卷纲更新被拒绝（该卷可能已在写作）'
}

/** 管线相位变化 → 主理人主动开口（确定性模板，零 LLM 成本）。 */
function startPhaseWatcher() {
  if (watcherStarted) return
  watcherStarted = true
  const ctl = auto()
  watch(() => ctl.state.value.phase, (p, prev) => {
    if (p === prev) return
    const s = ctl.state.value
    if (p === 'awaiting-canon-review') {
      const c = s.canon
      push({
        role: 'assistant',
        text: c
          ? `故事圣经定稿了，停靠等你过目：\n${buildCanonDigest(c as any)}\n要改哪里直接说；没问题就放行。`
          : '故事圣经定稿了，停靠等你过目。没问题就放行。',
        options: [{ label: '通过，继续', send: '__approve_canon__' }]
      })
    } else if (p === 'awaiting-volume-review') {
      const vol = s.volumes[s.currentVolumeIndex]
      const next = s.volumes[s.currentVolumeIndex + 1]
      push({
        role: 'assistant',
        text: buildVolumeReport({
          volumeNumber: s.currentVolumeIndex + 1,
          volumeTitle: vol?.title || '',
          chaptersWritten: s.chapters.length,
          totalChapters: s.totalChapters,
          lastSummaries: s.chapters.slice(-3).map(c => c.summary).filter(Boolean),
          nextVolume: next
            ? { number: s.currentVolumeIndex + 2, title: next.title, opening: next.opening, climax: next.climax, hook_to_next: next.hook_to_next }
            : undefined
        }),
        options: [
          { label: '继续下一卷', send: '__approve_volume__' },
          { label: '调整下卷大纲', send: '下一卷的卷纲我想调整一下' },
          { label: '这卷有问题', send: '这一卷有问题，我们展开说说' }
        ]
      })
    } else if (p === 'completed') {
      push({ role: 'assistant', text: `全书完成，共 ${s.chapters.length} 章，已归档进藏本书库。可以去藏本阅读，或让精修工厂过一遍去 AI 味。` })
    } else if (p === 'insufficient-balance') {
      push({
        role: 'assistant',
        text: 'API 余额不足，管线已安全暂停（进度已保存，一个字都不会丢）。充值后点下面按钮或说"继续"。',
        options: [{ label: '充好了，继续', send: '继续写' }]
      })
    } else if (p === 'error') {
      push({
        role: 'assistant',
        text: `管线出错停止：${s.lastError || '未知错误'}。可以直接重试续跑；反复出错的话告诉我细节。`,
        options: [{ label: '重试续跑', send: '继续写' }]
      })
    }
  })
}

async function loadChatState() {
  startPhaseWatcher()
  if (loaded) return
  loaded = true
  try {
    const raw = await readSharedFile(AGENT_CHAT_FILE)
    if (raw && raw.trim() && raw.trim() !== '{}') {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed.messages)) messages.value = parsed.messages
    }
  } catch { /* 首次没有文件是正常状态 */ }
  if (messages.value.length === 0) {
    push({
      role: 'assistant',
      text: '我是主理人。想开新书就把想法扔给我，一句话也行；也可以问当前书的进度，或随时对后面的剧情提要求。',
      options: [
        { label: '开新书', send: '我想开一本新书' },
        { label: '看看进度', send: '现在写到哪了？' }
      ]
    })
  }
}

async function sendUserMessage(text: string) {
  const t = (text || '').trim()
  if (!t || busy.value) return
  push({ role: 'user', text: t })
  busy.value = true
  try {
    await runAgentTurn()
  } finally {
    busy.value = false
  }
}

async function clickOption(opt: AgentQuickOption) {
  if (busy.value) return
  const ctl = auto()
  if (opt.send === '__retry__') {
    busy.value = true
    try { await runAgentTurn() } finally { busy.value = false }
    return
  }
  if (opt.send === '__confirm_cancel__') {
    ctl.cancel()
    push({ role: 'note', text: '已停止本书管线。已写章节与状态都在，可从藏本查看；想重开随时说' })
    return
  }
  if (opt.send === '__approve_canon__') {
    await ctl.approveCanon()
    push({ role: 'note', text: '故事圣经已放行，管线继续' })
    return
  }
  if (opt.send === '__approve_volume__') {
    await ctl.approveVolume()
    push({ role: 'note', text: '已放行，开始写下一卷' })
    return
  }
  await sendUserMessage(opt.send)
}

async function confirmSeed() {
  if (!pendingSeed.value) return
  let seed
  try {
    seed = finalizeSeed(pendingSeed.value)
  } catch (e: any) {
    push({ role: 'note', text: `种子校验失败：${e?.message || e}` })
    return
  }
  pendingSeed.value = null
  push({ role: 'note', text: `发车：《${seed.title || '未定名'}》 ${seed.genre} · ${seed.targetChapters} 章 · ${seed.targetWordsPerChapter} 字/章 · 风格档 ${seed.marketStyle}` })
  await auto().start(seed, { reviewCanon: true, volumeReview: true })
}

export function useAgentChat() {
  return {
    messages: readonly(messages),
    busy: readonly(busy),
    pendingSeed: readonly(pendingSeed),
    loadChatState,
    sendUserMessage,
    clickOption,
    confirmSeed
  }
}
```

注意：`useAutoNovel.ts` 需确认 `LongVolume` 已 export（是，`export interface LongVolume`）；`classifyErrorKind` 已 export。若 `state` 的 DeepReadonly 类型与 `buildCanonDigest` 参数不兼容，用 `as any` 传入（已在代码中）。

- [ ] **Step 2: 验证**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit` → 无错误
Run: `& "node_modules/.bin/vitest.cmd" run` → 全部 PASS

- [ ] **Step 3: Commit** — `feat(agent): useAgentChat 主理人大脑（tool-loop + 相位播报 + 哨兵确认）`

---

### Task 8: `AgentStudio.vue` 三栏视图 + 路由/导航

**Files:**
- Create: `src/views/AgentStudio.vue`
- Modify: `src/router/index.ts`（加 `/agent`）
- Modify: `src/App.vue:90-102`（mainRoutes 收缩）
- Modify: `src/views/Dashboard.vue:9`（引流指向 /agent）

**Interfaces:**
- Consumes: `useAgentChat()`（Task 7）、`useAutoNovel()`、`readSharedFile`

- [ ] **Step 1: 路由**

`src/router/index.ts` 在 `/auto` 行后加：

```ts
    { path: '/agent', name: 'agent', component: () => import('@/views/AgentStudio.vue'), meta: { title: '主理人', icon: '◈' } },
```

- [ ] **Step 2: App.vue 导航收缩**

`mainRoutes` computed 整体替换为（保留 computed 包装；若 `projectStore` 因此不再被引用则删除其 import）：

```ts
const mainRoutes = computed(() => {
  return [
    { path: '/', meta: { title: '案头' }, locked: false },
    { path: '/agent', meta: { title: '主理人' }, locked: false },
    { path: '/refinery', meta: { title: '精修' }, locked: false },
    { path: '/reader', meta: { title: '藏本' }, locked: false },
    { path: '/health', meta: { title: '校勘' }, locked: false },
    { path: '/config', meta: { title: '设色' }, locked: false }
  ]
})
```

先读 `App.vue:85-110` 确认 computed 内是否有其它逻辑（如 locked 计算被别处复用），只动 mainRoutes 本体。旧路由（/auto /studio /script /production /publishing）**保留在 router 里**，只是不出现在导航。

- [ ] **Step 3: Dashboard 引流**

`src/views/Dashboard.vue:9` 的 `@click="$router.push('/auto')"` 改为 `@click="$router.push('/agent')"`（卡内文案先读再最小调整，保持"扔一句话"心智即可）。

- [ ] **Step 4: AgentStudio.vue**

完整实现（样式全部走 CSS 变量；布局三栏 grid，窄屏折叠右栏）：

```vue
<template>
  <div class="agent-studio">
    <!-- 左栏：书架 -->
    <aside class="shelf">
      <h3>书架</h3>
      <div class="book current" v-if="state.seed">
        <div class="book-title">{{ state.outline?.title || state.seed.title || '进行中' }}</div>
        <div class="book-meta">{{ state.chapters.length }}/{{ state.totalChapters || '?' }} 章 · {{ phaseText }}</div>
      </div>
      <div class="book empty" v-else>还没开书 · 跟主理人说一句话就行</div>
      <div class="book archived" v-for="b in libraryBooks" :key="b.id || b.title" @click="$router.push('/reader')">
        <div class="book-title">{{ b.title || '未命名' }}</div>
        <div class="book-meta">藏本 · 点击去阅读器</div>
      </div>
    </aside>

    <!-- 中栏：对话流 -->
    <main class="chat">
      <!-- 跑批常驻进度条 -->
      <div class="progress-strip" v-if="showProgress">
        <span class="phase">{{ phaseText }}</span>
        <div class="bar"><div class="fill" :style="{ width: Math.round(state.progress * 100) + '%' }"></div></div>
        <span class="nums">{{ state.chapters.length }}/{{ state.totalChapters }} 章</span>
        <button v-if="isRunning" @click="auto.pause()">暂停</button>
        <button v-else-if="canResume" @click="auto.resume()">继续</button>
      </div>

      <!-- 资产预览覆盖层 -->
      <div class="preview" v-if="previewTitle">
        <div class="preview-head">
          <strong>{{ previewTitle }}</strong>
          <button @click="previewTitle = ''; previewText = ''">关闭</button>
        </div>
        <pre class="preview-body">{{ previewText }}</pre>
      </div>

      <div class="messages" ref="messagesEl" v-show="!previewTitle">
        <div v-for="m in chat.messages.value" :key="m.id" class="msg" :class="m.role">
          <div class="bubble">
            <div class="text">{{ m.text }}</div>
            <!-- seed 确认卡 -->
            <div class="seed-card" v-if="m.seedDraft">
              <div class="seed-row"><span>种子句</span><b>{{ m.seedDraft.seedSentence }}</b></div>
              <div class="seed-row"><span>题材</span><b>{{ m.seedDraft.genre }}</b></div>
              <div class="seed-row"><span>章数</span><b>{{ m.seedDraft.targetChapters }}</b></div>
              <div class="seed-row"><span>每章字数</span><b>{{ m.seedDraft.targetWordsPerChapter || 2500 }}</b></div>
              <div class="seed-row"><span>风格档</span><b>{{ m.seedDraft.marketStyle || 'tomato' }}</b></div>
              <div class="seed-actions" v-if="chat.pendingSeed.value">
                <button class="primary" @click="chat.confirmSeed()">确认发车</button>
                <button @click="chat.sendUserMessage('种子还要改一下')">还要改</button>
              </div>
            </div>
            <div class="opts" v-if="m.options?.length && isLastMessage(m.id)">
              <button v-for="o in m.options" :key="o.label" @click="chat.clickOption(o)">{{ o.label }}</button>
            </div>
          </div>
        </div>
        <div class="msg assistant" v-if="chat.busy.value"><div class="bubble thinking">主理人思考中…</div></div>
      </div>

      <div class="composer" v-show="!previewTitle">
        <textarea
          v-model="draft"
          rows="2"
          placeholder="跟主理人说点什么…（Enter 发送，Shift+Enter 换行）"
          @keydown.enter.exact.prevent="send"
        ></textarea>
        <button class="send" :disabled="chat.busy.value || !draft.trim()" @click="send">发送</button>
      </div>
    </main>

    <!-- 右栏：作品资产 -->
    <aside class="assets">
      <h3>作品资产</h3>
      <div class="asset" @click="openBible">设定圣经</div>
      <div class="asset" v-if="state.canon" @click="openCanon">故事圣经（{{ state.canon.cards.length }} 卡）</div>
      <div class="asset" v-if="state.worldState" @click="openWorldState">世界状态</div>
      <details v-if="state.volumes.length" open>
        <summary>卷纲（{{ state.volumes.length }} 卷）</summary>
        <div class="asset sub" v-for="(v, i) in state.volumes" :key="v.number" @click="openVolume(i)">
          第 {{ v.number }} 卷 {{ v.title }}{{ v.chapters?.length ? '' : ' · 未展开' }}
        </div>
      </details>
      <details v-if="state.chapters.length">
        <summary>章节（{{ state.chapters.length }}）</summary>
        <div class="asset sub" v-for="c in recentChapters" :key="c.index" @click="openChapter(c.index)">
          第 {{ c.index + 1 }} 章 {{ c.title }}
        </div>
        <div class="asset sub hint" v-if="state.chapters.length > 30" @click="$router.push('/reader')">全部章节去藏本看…</div>
      </details>
    </aside>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch, nextTick } from 'vue'
import { useAutoNovel } from '@/composables/useAutoNovel'
import { useAgentChat } from '@/composables/useAgentChat'
import { readSharedFile } from '@/api/ipc'

const auto = useAutoNovel()
const chat = useAgentChat()
const state = auto.state
const isRunning = auto.isRunning
const canResume = auto.canResume

const draft = ref('')
const previewTitle = ref('')
const previewText = ref('')
const libraryBooks = ref<Array<{ id?: string; title?: string }>>([])
const messagesEl = ref<HTMLElement | null>(null)

const PHASE_TEXT: Record<string, string> = {
  idle: '空闲', 'building-world': '构建世界', 'building-canon': '定稿圣经',
  'awaiting-canon-review': '圣经待检阅', 'planning-outline': '规划卷纲',
  'expanding-volume': '展开章纲', 'writing-chapters': '逐章写作',
  'awaiting-volume-review': '本卷待检阅', completed: '已完本',
  error: '出错', 'insufficient-balance': '余额不足', paused: '已暂停'
}
const phaseText = computed(() => PHASE_TEXT[state.value.phase] || state.value.phase)
const showProgress = computed(() => state.value.phase !== 'idle' && state.value.phase !== 'completed')
const recentChapters = computed(() => state.value.chapters.slice(-30))

function isLastMessage(id: string): boolean {
  const list = chat.messages.value
  return list.length > 0 && list[list.length - 1].id === id
}

function send() {
  const t = draft.value.trim()
  if (!t) return
  draft.value = ''
  void chat.sendUserMessage(t)
}

async function openBible() {
  try {
    const raw = await readSharedFile('studio_bible.json')
    previewTitle.value = '设定圣经'
    previewText.value = raw && raw.trim() !== '{}' ? raw : '（还没有设定圣经）'
  } catch { previewTitle.value = '设定圣经'; previewText.value = '（读取失败）' }
}
function openCanon() {
  previewTitle.value = '故事圣经'
  previewText.value = JSON.stringify(state.value.canon, null, 2)
}
function openWorldState() {
  previewTitle.value = '世界状态'
  previewText.value = JSON.stringify(state.value.worldState, null, 2)
}
function openVolume(i: number) {
  const v = state.value.volumes[i]
  previewTitle.value = `第 ${v.number} 卷《${v.title}》卷纲`
  previewText.value = [
    `开篇：${v.opening}`, `中转：${v.midpoint}`, `高潮：${v.climax}`, `卷末钩子：${v.hook_to_next}`,
    `关键角色：${v.key_characters.join('、')}`, `核心冲突：${v.key_conflicts.join('、')}`,
    v.chapters?.length ? `\n已展开 ${v.chapters.length} 章：\n${v.chapters.map(c => `${c.number}. ${c.title}`).join('\n')}` : '\n（章纲未展开）'
  ].join('\n')
}
function openChapter(index: number) {
  const c = state.value.chapters.find(x => x.index === index)
  if (!c) return
  previewTitle.value = `第 ${index + 1} 章《${c.title}》（${c.wordCount} 字）`
  previewText.value = c.content || '（本章生成失败，无正文）'
}

watch(() => chat.messages.value.length, async () => {
  await nextTick()
  messagesEl.value?.scrollTo({ top: messagesEl.value.scrollHeight })
})

onMounted(async () => {
  await auto.loadPersistedState()
  await chat.loadChatState()
  try {
    const raw = await readSharedFile('library_index.json')
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) libraryBooks.value = parsed
    else if (Array.isArray(parsed?.books)) libraryBooks.value = parsed.books
  } catch { /* 没有藏本索引是正常状态 */ }
})
</script>

<style scoped>
.agent-studio {
  display: grid;
  grid-template-columns: 200px 1fr 240px;
  gap: 12px;
  height: calc(100vh - 90px);
  padding: 12px;
}
.shelf, .assets {
  background: var(--paper);
  border: 1px solid var(--border, var(--ink));
  border-radius: var(--radius-lg);
  padding: 12px;
  overflow-y: auto;
}
.shelf h3, .assets h3 {
  margin: 0 0 10px;
  font-family: var(--font-serif);
  font-size: 14px;
  color: var(--ink);
}
.book {
  padding: 8px;
  border-radius: var(--radius);
  margin-bottom: 8px;
  border: 1px solid transparent;
}
.book.current { border-color: var(--accent); }
.book.archived { cursor: pointer; opacity: 0.8; }
.book.empty { color: var(--ink-muted, var(--ink)); font-size: 12px; opacity: 0.7; }
.book-title { font-size: 13px; color: var(--ink); }
.book-meta { font-size: 11px; color: var(--ink-muted, var(--ink)); opacity: 0.7; margin-top: 2px; }
.chat {
  display: flex;
  flex-direction: column;
  background: var(--paper);
  border: 1px solid var(--border, var(--ink));
  border-radius: var(--radius-lg);
  overflow: hidden;
}
.progress-strip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border, var(--ink));
  font-size: 12px;
  color: var(--ink);
}
.progress-strip .bar {
  flex: 1;
  height: 4px;
  background: var(--paper-deep, var(--paper));
  border-radius: var(--radius);
  overflow: hidden;
}
.progress-strip .fill { height: 100%; background: var(--accent); }
.progress-strip button {
  font-size: 12px;
  padding: 2px 10px;
  border: 1px solid var(--accent);
  border-radius: var(--radius);
  background: transparent;
  color: var(--accent);
  cursor: pointer;
}
.messages { flex: 1; overflow-y: auto; padding: 16px; }
.msg { display: flex; margin-bottom: 12px; }
.msg.user { justify-content: flex-end; }
.msg .bubble {
  max-width: 78%;
  padding: 10px 12px;
  border-radius: var(--radius-lg);
  font-size: 14px;
  line-height: 1.7;
  color: var(--ink);
  background: var(--paper-deep, var(--paper));
  border: 1px solid var(--border, var(--ink));
  white-space: pre-wrap;
}
.msg.user .bubble { background: var(--accent); color: var(--paper); border-color: var(--accent); }
.msg.note .bubble { font-size: 12px; opacity: 0.75; border-style: dashed; }
.bubble.thinking { opacity: 0.6; font-style: italic; }
.opts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.opts button, .seed-actions button {
  font-size: 12px;
  padding: 4px 12px;
  border: 1px solid var(--accent);
  border-radius: var(--radius);
  background: transparent;
  color: var(--accent);
  cursor: pointer;
}
.seed-actions button.primary { background: var(--accent); color: var(--paper); }
.seed-card {
  margin-top: 8px;
  padding: 8px;
  border: 1px solid var(--border, var(--ink));
  border-radius: var(--radius);
  font-size: 12px;
}
.seed-row { display: flex; gap: 8px; margin-bottom: 4px; }
.seed-row span { opacity: 0.6; min-width: 60px; }
.seed-actions { display: flex; gap: 8px; margin-top: 8px; }
.composer {
  display: flex;
  gap: 8px;
  padding: 10px 12px;
  border-top: 1px solid var(--border, var(--ink));
}
.composer textarea {
  flex: 1;
  resize: none;
  border: 1px solid var(--border, var(--ink));
  border-radius: var(--radius);
  background: var(--paper);
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: 14px;
  padding: 8px;
}
.composer .send {
  align-self: flex-end;
  padding: 8px 18px;
  border: none;
  border-radius: var(--radius);
  background: var(--accent);
  color: var(--paper);
  cursor: pointer;
}
.composer .send:disabled { opacity: 0.4; cursor: default; }
.preview { flex: 1; display: flex; flex-direction: column; overflow: hidden; }
.preview-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border, var(--ink));
  color: var(--ink);
}
.preview-head button {
  font-size: 12px;
  padding: 2px 10px;
  border: 1px solid var(--border, var(--ink));
  border-radius: var(--radius);
  background: transparent;
  color: var(--ink);
  cursor: pointer;
}
.preview-body {
  flex: 1;
  overflow-y: auto;
  margin: 0;
  padding: 12px;
  font-family: var(--font-serif);
  font-size: 13px;
  line-height: 1.8;
  color: var(--ink);
  white-space: pre-wrap;
}
.asset {
  padding: 6px 8px;
  font-size: 13px;
  color: var(--ink);
  border-radius: var(--radius);
  cursor: pointer;
}
.asset:hover { background: var(--paper-deep, var(--paper)); }
.asset.sub { font-size: 12px; padding-left: 16px; }
.asset.hint { opacity: 0.6; }
.assets details summary {
  font-size: 13px;
  color: var(--ink);
  cursor: pointer;
  padding: 6px 8px;
}
@media (max-width: 1100px) {
  .agent-studio { grid-template-columns: 1fr; }
  .shelf, .assets { display: none; }
}
</style>
```

注意：`--border` / `--paper-deep` / `--ink-muted` 若主题里不存在，写法已带回退值；实现时先 `grep -n "\-\-border\|--paper-deep\|--ink-muted" src/App.vue`，存在就直接用、不存在就保留回退写法。

- [ ] **Step 5: 验证**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit` → 无错误
Run: `& "node_modules/.bin/vite.cmd" build` → 构建成功

- [ ] **Step 6: Commit** — `feat(agent): AgentStudio 三栏主理人视图 + 导航收缩 + 案头引流`

---

### Task 9: Omni → NovGen 品牌层改名

**Files:**
- Modify: `src-tauri/tauri.conf.json:3`（productName）、`:12`（window title）、并新增 `mainBinaryName`
- Modify: `src-tauri/Cargo.toml`（加 `[[bin]]`）
- Modify: `package.json:2`（name）
- Modify: `index.html:7`（title）
- Modify: `README.md`、`CLAUDE.md`（工作流命令与称呼）
- Modify: `grep -rn "Omni" src/` 命中的**用户可见文案**

**硬红线（改了丢数据，逐条对照不许动）：**
- keyring service `omni-factory`（`src-tauri/src/keys.rs`）
- 工作区路径 `omni-factory`（`src-tauri/src/state.rs`——先 `grep -n "omni-factory" src-tauri/src/state.rs` 确认是硬编码字符串，确认后**保持原样**）
- `OMNI_SHARED_WORKSPACE` 环境变量、tracing target `omni::`、localStorage `omni.dev.longformThreshold`
- `tauri.conf.json` 的 `identifier` 字段
- 状态文件名（auto_novel_state.json 等）

- [ ] **Step 1: 应用壳**

`src-tauri/tauri.conf.json`：`"productName": "NovGen"`；窗口 `"title": "NovGen | 网文自动化编写系统"`；顶层加 `"mainBinaryName": "novgen"`。
`src-tauri/Cargo.toml` 的 `[package]` 段之后加：

```toml
[[bin]]
name = "novgen"
path = "src/main.rs"
```

`package.json`：`"name": "novgen-ui"`。`index.html`：`<title>NovGen · 网文创作台</title>`。

- [ ] **Step 2: 前端文案**

`grep -rn "Omni" src/` 逐条看：UI 可见文案（如 Dashboard 标题、关于文本）改 NovGen；代码标识符（如 `omni-modal-*` CSS 类、`omni.dev.*` key）**不动**。

- [ ] **Step 3: 构建验证（exe 改名生效）**

```powershell
taskkill //IM omni-factory.exe //F 2>$null; taskkill //IM novgen.exe //F 2>$null
& "node_modules/.bin/vite.cmd" build
cargo build --release --manifest-path src-tauri/Cargo.toml
Test-Path src-tauri/target/release/novgen.exe   # 期待 True
Start-Process src-tauri/target/release/novgen.exe
```

启动后窗口标题应为 `NovGen | 网文自动化编写系统`，且旧书数据完好（藏本/进度都在——工作区路径没动）。若 `mainBinaryName` 导致 tauri 构建报错，去掉该字段仅留 `[[bin]]`，重新验证。

- [ ] **Step 4: 文档同步**

README.md 顶部名称与构建产物行；CLAUDE.md：§0"你被授权做的事"的 taskkill 命令、§4 exe 路径、其余 Omni 称呼改 NovGen（保留"硬红线"里对 omni-factory 数据标识的描述——那些名字本来就不改）。

- [ ] **Step 5: Commit** — `feat(brand): Omni-Factory 更名 NovGen（品牌层；数据层标识原样保留）`

---

### Task 10: 全量校验 + 黑盒冒烟

**Files:** 无新增（验证任务）

- [ ] **Step 1: 全套本地校验**

```powershell
& "node_modules/.bin/vue-tsc.cmd" --noEmit
& "node_modules/.bin/vitest.cmd" run
cargo test --lib --manifest-path src-tauri/Cargo.toml
& "node_modules/.bin/vite.cmd" build
cargo build --release --manifest-path src-tauri/Cargo.toml
```

Expected: 全部通过（vitest 应为 98+ 新增约 20 spec）。

- [ ] **Step 2: CDP 黑盒冒烟（真实 exe）**

```powershell
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9223'
Start-Process src-tauri/target/release/novgen.exe
```

连 `http://127.0.0.1:9223/json/list` 拿 page target，`Runtime.evaluate` 依次验证：
1. 导航含"主理人"，点击进入 `/agent`，三栏渲染、欢迎消息 + 两个快捷按钮存在
2. 输入框发一句"现在写到哪了？"→ 主理人回复包含当前进度（真实 LLM 调用，验证 concierge 路由 + JSON 协议 + 状态摘要三点接通）
3. 点资产栏"设定圣经"→ 预览打开
4. 若当前有跑批中的书：进度条 strip 显示、旧进度数字正确（数据兼容验证）
5. 检查 `agent_chat_state.json` 已落盘且含刚才两条消息

- [ ] **Step 3: 连贯性卫兵**

本计划未改 chronicler/archivist/worldbuilder prompt（gate 只动了循环控制流），无需连贯性 sanity check。如执行中偏离计划动了这些 prompt，必须补跑。

- [ ] **Step 4: Commit（如冒烟中有修补）** — `fix(agent): 黑盒冒烟修补`

---

## Self-Review 记录

- **Spec 覆盖**：三栏布局(T8)、对话引导+seed确认卡(T6/T7/T8)、canon 闸门接对话(T7 watcher + update_canon)、跑批转向盘(T7 executeAction)、卷间 gate 可开关(T5/T7)、JSON 协议+quick actions(T1/T7/T8)、持久化(T7 persistChat)、错误播报(T7 watcher error/insufficient-balance 分支)、测试(T1/T2/T3/T5 vitest + T10 CDP)、改名含 exe(T9)、旧视图退导航留路由(T8)——spec §1-§10 全部有任务对应
- **占位符扫描**：Task 4 Step 2 的 Rust 默认配置块与 Task 5 Step 7 的按钮 class 是"读相邻代码后镜像写法"，值已给死，不算 TBD；其余任务代码完整
- **类型一致性**：`AgentQuickOption{label,send}`、`ParsedAgentTurn`、`SeedDraft`、`buildStatusDigest/buildVolumeReport/buildCanonDigest` 签名在 T1/T2/T3 定义与 T7/T8 使用处一致；`approveVolume/setVolumeReview/updateVolume` 在 T5 定义与 T7 调用一致；哨兵字符串 `__retry__/__confirm_cancel__/__approve_canon__/__approve_volume__` 在 T7 内自洽
