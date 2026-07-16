# Slice 0.5 P0 claim-source ledger 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用「写作方申报 + 异源凭证官提取 + 程序三重对账」堵死编辑稿凭空新增事实而四审误批的 P0，让七个真实回归样本全部被确定性拒绝。

**Architecture:** 新增纯函数模块 `spikeClaimLedger.ts`（章级权威索引 / 申报校验 / 对账）；凭证官改用章内权威知识包与专用 `GroundingAuditArtifact` 输出（M3 主链）；DAG 在每轮凭证审查后插入确定性对账节点，砚秋只消费程序合成的凭证工件；机械闸新增拉丁词元与锁定事实顶撞两条规则。

**Tech Stack:** TypeScript + Vitest（纯函数，无 IPC）；不新增任何依赖。

**对应 spec:** `docs/superpowers/specs/2026-07-16-spike-claim-ledger-design.md`

## Global Constraints

- 仅改 `src/runtime/spike/`、`src/runtime/subagents/types.ts` 不动、正式管线（`useAutoNovel.ts` 等）与用户数据一律不碰。
- 不新增 npm 包或 Rust crate；不改 DeepSeek 全 Flash 正式配置。
- 凭证官 attempt 链不落 DeepSeek：`modelRole: 'concierge'`（M3）即可——现有 `spikeAttemptsFor('concierge')` 产出 concierge×3 → editor(M2.7)×3，天然满足。
- 程序只做确定性校验与对账，**绝不补造**人物、剧情、证据或审查语义；语义缺失走既有语义重试链。
- 用户可见呈现（stage label、报告、对账 summary）用人话，claim/source id 等术语只进诊断字段。
- 本机命令：`& "node_modules/.bin/vitest.cmd" run <file>`、`& "node_modules/.bin/vue-tsc.cmd" --noEmit`、`& "node_modules/.bin/vite.cmd" build`；**不要用 `npm run`**（本机损坏）。
- PowerShell 下 git commit 中文消息必须写进文件用 `git commit -F <file>`（ASCII 双引号会被 argv 拆碎）。
- 每个任务门禁通过后 commit 到当前分支，**不 push**。

---

### Task 1: `spikeClaimLedger.ts` — 权威索引、申报校验、对账

**Files:**
- Create: `src/runtime/spike/spikeClaimLedger.ts`
- Test: `src/runtime/spike/spikeClaimLedger.spec.ts`

**Interfaces:**
- Consumes: `SPIKE_SAMPLE_BOOK` / `requireChapter` / `buildRoleKnowledgePacket`（`./spikeSample`）、`SpikePriorChapter`（`./spikePrompts`，type-only）、`SpikeReviewArtifact` / `ReviewMergeArtifact`（`./spikeStageSchemas`，type-only）、`StructuredValidationIssue`（`@/utils/structuredResultAdapter`）。
- Produces（后续任务全部依赖，签名以此为准）:
  - `CLAIM_CATEGORIES: readonly string[]`、`type ClaimCategory`
  - `interface ChapterClaim { quote: string; category: ClaimCategory; sourceRefs: string[]; newInvention?: boolean }`
  - `interface AuthoritySource { id: string; text: string }`
  - `interface AuthorityIndex { chapterIndex: number; sources: AuthoritySource[]; ids: Set<string>; normalizedCorpus: string }`
  - `interface ApprovedInvention { id: string; chapterIndex: number; quote: string; reason: string }`
  - `buildChapterAuthorityIndex(chapterIndex: number, prior: SpikePriorChapter[], approvedInventions: ApprovedInvention[]): AuthorityIndex`
  - `validateChapterClaims(claims: unknown, chapterText: string, index: AuthorityIndex): StructuredValidationIssue[]`
  - `interface GroundingExtractedClaim { quote: string; category: ClaimCategory; verdict: 'sourced' | 'unsourced' | 'proposal-as-fact'; sourceRefs: string[]; note: string }`
  - `interface PendingInvention { quote: string; category: ClaimCategory; note: string }`
  - `interface ClaimReconciliation { review: SpikeReviewArtifact; pendingInventions: PendingInvention[] }`
  - `reconcileChapterClaims(input: { chapterIndex: number; writerClaims: ChapterClaim[]; extracted: GroundingExtractedClaim[]; index: AuthorityIndex }): ClaimReconciliation`
  - `withInventionRemovals(decision: ReviewMergeArtifact, pendingInventions: PendingInvention[]): { decision: ReviewMergeArtifact; removedQuotes: string[] }`
  - `normalizeQuote(text: string): string`（`\s` 全剥离）

- [ ] **Step 1: 写失败测试**

`src/runtime/spike/spikeClaimLedger.spec.ts`：

```ts
import { describe, expect, it } from 'vitest'
import {
  buildChapterAuthorityIndex,
  reconcileChapterClaims,
  validateChapterClaims,
  withInventionRemovals,
  type ChapterClaim,
  type GroundingExtractedClaim
} from './spikeClaimLedger'

const noInventions: [] = []

describe('buildChapterAuthorityIndex', () => {
  it('第 1 章收录读者已知事实与本章契约，排除隐藏事实与锁定结局', () => {
    const index = buildChapterAuthorityIndex(1, [], noInventions)
    expect(index.ids.has('fact:rusting-key')).toBe(true)
    expect(index.ids.has('contract:mustHappen[2]')).toBe(true)
    expect(index.ids.has('role:lin-yan:belief:lin-yan:1')).toBe(true)
    expect(index.ids.has('cue:lin-yan:1')).toBe(true)
    expect(index.ids.has('fact:forgetting-office')).toBe(false)
    expect(index.ids.has('fact:key-truth')).toBe(false)
    expect(index.normalizedCorpus).not.toContain('回声井')
    expect(index.normalizedCorpus).not.toContain('索引合金')
  })

  it('earliestReaderChapter 晚于本章的事实不入索引', () => {
    expect(buildChapterAuthorityIndex(1, [], noInventions).ids.has('fact:archive-anomaly')).toBe(false)
    expect(buildChapterAuthorityIndex(2, [], noInventions).ids.has('fact:archive-anomaly')).toBe(true)
  })

  it('已提交章节与更早章节 adopt 的新发明入索引，本章及之后的不入', () => {
    const prior = [{ index: 1, title: '每天生锈的钥匙', summary: '摘要', endingState: '结束', tail: '尾部' }]
    const inventions = [
      { id: 'invention:1:1', chapterIndex: 1, quote: '门口的旧风铃', reason: '砚秋已采纳' },
      { id: 'invention:2:1', chapterIndex: 2, quote: '不该出现', reason: '本章产物' }
    ]
    const index = buildChapterAuthorityIndex(2, prior, inventions)
    expect(index.ids.has('prior:1:summary')).toBe(true)
    expect(index.ids.has('invention:1:1')).toBe(true)
    expect(index.ids.has('invention:2:1')).toBe(false)
  })
})

describe('validateChapterClaims', () => {
  const index = buildChapterAuthorityIndex(1, [], noInventions)
  const text = '林砚记得姐姐留下的旧钥匙每天清晨重新长出薄锈。'

  it('引证逐字在正文且来源有效时通过', () => {
    const claims: ChapterClaim[] = [{
      quote: '旧钥匙每天清晨重新长出薄锈',
      category: 'object-origin',
      sourceRefs: ['fact:rusting-key']
    }]
    expect(validateChapterClaims(claims, text, index)).toEqual([])
  })

  it('伪造引证（不在正文）被拒', () => {
    const claims: ChapterClaim[] = [{ quote: '他用WD-40擦过凹槽', category: 'past-event', sourceRefs: ['fact:rusting-key'] }]
    expect(validateChapterClaims(claims, text, index).length).toBeGreaterThan(0)
  })

  it('引用不存在或被排除的 source id 被拒', () => {
    const claims: ChapterClaim[] = [{ quote: '旧钥匙每天清晨重新长出薄锈', category: 'object-origin', sourceRefs: ['fact:key-truth'] }]
    expect(validateChapterClaims(claims, text, index).length).toBeGreaterThan(0)
  })

  it('非发明申报必须至少一个来源；发明申报不得带来源', () => {
    expect(validateChapterClaims(
      [{ quote: '旧钥匙每天清晨重新长出薄锈', category: 'object-origin', sourceRefs: [] }], text, index
    ).length).toBeGreaterThan(0)
    expect(validateChapterClaims(
      [{ quote: '旧钥匙每天清晨重新长出薄锈', category: 'object-origin', sourceRefs: ['fact:rusting-key'], newInvention: true }], text, index
    ).length).toBeGreaterThan(0)
  })

  it('claims 非数组或类别非法被拒', () => {
    expect(validateChapterClaims('x', text, index).length).toBeGreaterThan(0)
    expect(validateChapterClaims([{ quote: '旧钥匙每天清晨重新长出薄锈', category: 'vibe', sourceRefs: ['fact:rusting-key'] }], text, index).length).toBeGreaterThan(0)
  })
})

describe('reconcileChapterClaims', () => {
  const index = buildChapterAuthorityIndex(1, [], noInventions)
  const sourced: GroundingExtractedClaim = {
    quote: '钥匙每天清晨重新长出薄锈', category: 'object-origin',
    verdict: 'sourced', sourceRefs: ['fact:rusting-key'], note: '权威事实原文'
  }
  const unsourced: GroundingExtractedClaim = {
    quote: '她那天穿的是那件洗得发白的藏青色外套', category: 'past-event',
    verdict: 'unsourced', sourceRefs: [], note: '无任何来源'
  }

  it('全部 sourced 时批准且无待裁发明', () => {
    const result = reconcileChapterClaims({ chapterIndex: 1, writerClaims: [], extracted: [sourced], index })
    expect(result.review.approved).toBe(true)
    expect(result.review.dimension).toBe('grounding')
    expect(result.pendingInventions).toEqual([])
  })

  it('未申报且无来源 → UNDECLARED_UNSOURCED_CLAIM high，审查拒绝', () => {
    const result = reconcileChapterClaims({ chapterIndex: 1, writerClaims: [], extracted: [unsourced], index })
    expect(result.review.approved).toBe(false)
    expect(result.review.findings.some(item => item.code === 'UNDECLARED_UNSOURCED_CLAIM' && item.severity === 'high')).toBe(true)
    expect(result.review.requiredRevisions.length).toBeGreaterThan(0)
  })

  it('申报为 new-invention 的无来源主张进入待裁清单而非 finding', () => {
    const writerClaims: ChapterClaim[] = [{
      quote: '洗得发白的藏青色外套', category: 'past-event', sourceRefs: [], newInvention: true
    }]
    const result = reconcileChapterClaims({ chapterIndex: 1, writerClaims, extracted: [unsourced], index })
    expect(result.review.approved).toBe(true)
    expect(result.pendingInventions).toHaveLength(1)
    expect(result.pendingInventions[0].quote).toContain('藏青色外套')
  })

  it('写作方申报的发明即使凭证官漏看也进待裁清单（申报即登记）', () => {
    const writerClaims: ChapterClaim[] = [{ quote: '门口的旧风铃', category: 'object-origin', sourceRefs: [], newInvention: true }]
    const result = reconcileChapterClaims({ chapterIndex: 1, writerClaims, extracted: [], index })
    expect(result.pendingInventions).toHaveLength(1)
  })

  it('凭证官自称 sourced 但引用无效 id → 防御性降级为 finding', () => {
    const fake: GroundingExtractedClaim = { ...sourced, sourceRefs: ['fact:key-truth'] }
    const result = reconcileChapterClaims({ chapterIndex: 1, writerClaims: [], extracted: [fake], index })
    expect(result.review.approved).toBe(false)
    expect(result.review.findings.some(item => item.code === 'UNVERIFIED_SOURCE_REF')).toBe(true)
  })
})

describe('withInventionRemovals', () => {
  it('remove 裁定强制 approved=false 并追加 REMOVE_INVENTION_n 返修项', () => {
    const decision = {
      chapterIndex: 1, approved: true, summary: '通过', requiredRevisions: [], retainedStrengths: [],
      inventionRulings: [
        { quote: '门口的旧风铃', ruling: 'adopt' as const, reason: '无害且有戏剧价值' },
        { quote: '藏青色外套', ruling: 'remove' as const, reason: '反向固化人物旧事' }
      ]
    }
    const pending = [
      { quote: '门口的旧风铃', category: 'object-origin' as const, note: '' },
      { quote: '藏青色外套', category: 'past-event' as const, note: '' }
    ]
    const result = withInventionRemovals(decision, pending)
    expect(result.decision.approved).toBe(false)
    expect(result.decision.requiredRevisions.some(item => item.code === 'REMOVE_INVENTION_2')).toBe(true)
    expect(result.removedQuotes).toEqual(['藏青色外套'])
  })

  it('全部 adopt 时裁决原样返回', () => {
    const decision = {
      chapterIndex: 1, approved: true, summary: '通过', requiredRevisions: [], retainedStrengths: [],
      inventionRulings: [{ quote: '门口的旧风铃', ruling: 'adopt' as const, reason: '采纳' }]
    }
    const result = withInventionRemovals(decision, [{ quote: '门口的旧风铃', category: 'object-origin', note: '' }])
    expect(result.decision.approved).toBe(true)
    expect(result.removedQuotes).toEqual([])
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/runtime/spike/spikeClaimLedger.spec.ts`
Expected: FAIL（模块不存在）

- [ ] **Step 3: 实现 `spikeClaimLedger.ts`**

```ts
import type { StructuredValidationIssue } from '@/utils/structuredResultAdapter'
import type { SpikePriorChapter } from './spikePrompts'
import { SPIKE_SAMPLE_BOOK, buildRoleKnowledgePacket, requireChapter } from './spikeSample'
import type { ReviewMergeArtifact, SpikeFinding, SpikeReviewArtifact } from './spikeStageSchemas'

export const CLAIM_CATEGORIES = [
  'past-event', 'habit-relation', 'object-origin', 'identity', 'precision', 'causal-conclusion'
] as const
export type ClaimCategory = typeof CLAIM_CATEGORIES[number]

export interface ChapterClaim {
  quote: string
  category: ClaimCategory
  sourceRefs: string[]
  newInvention?: boolean
}

export interface AuthoritySource { id: string; text: string }

export interface AuthorityIndex {
  chapterIndex: number
  sources: AuthoritySource[]
  ids: Set<string>
  normalizedCorpus: string
}

export interface ApprovedInvention {
  id: string
  chapterIndex: number
  quote: string
  reason: string
}

export interface GroundingExtractedClaim {
  quote: string
  category: ClaimCategory
  verdict: 'sourced' | 'unsourced' | 'proposal-as-fact'
  sourceRefs: string[]
  note: string
}

export interface PendingInvention {
  quote: string
  category: ClaimCategory
  note: string
}

export interface ClaimReconciliation {
  review: SpikeReviewArtifact
  pendingInventions: PendingInvention[]
}

export function normalizeQuote(text: string): string {
  return text.replace(/\s/g, '')
}

export function buildChapterAuthorityIndex(
  chapterIndex: number,
  prior: SpikePriorChapter[],
  approvedInventions: ApprovedInvention[]
): AuthorityIndex {
  const chapter = requireChapter(chapterIndex)
  const sources: AuthoritySource[] = [
    { id: 'premise', text: SPIKE_SAMPLE_BOOK.premise },
    { id: 'narrative', text: SPIKE_SAMPLE_BOOK.narrative }
  ]
  for (const fact of SPIKE_SAMPLE_BOOK.facts) {
    if (fact.earliestReaderChapter === null || fact.earliestReaderChapter > chapterIndex) continue
    sources.push({ id: `fact:${fact.id}`, text: fact.text })
    SPIKE_SAMPLE_BOOK.factInterpretations
      .filter(item => item.factId === fact.id)
      .forEach((item, index) => sources.push({ id: `interpretation:${fact.id}:${index + 1}`, text: item.text }))
  }
  sources.push(
    { id: 'contract:objective', text: chapter.objective },
    { id: 'contract:openingState', text: chapter.openingState },
    { id: 'contract:endingState', text: chapter.endingState },
    { id: 'contract:hook', text: chapter.hook }
  )
  chapter.mustHappen.forEach((text, index) => sources.push({ id: `contract:mustHappen[${index}]`, text }))
  for (const [roleId, cues] of Object.entries(chapter.rolePrivateCues)) {
    cues.forEach((text, index) => sources.push({ id: `cue:${roleId}:${index + 1}`, text }))
  }
  for (const roleId of chapter.participantIds) {
    const packet = buildRoleKnowledgePacket(roleId, chapterIndex)
    for (const item of packet.knowledgeItems) {
      sources.push({ id: `role:${roleId}:${item.ref}`, text: item.text })
    }
  }
  for (const item of prior.filter(entry => entry.index < chapterIndex)) {
    sources.push(
      { id: `prior:${item.index}:summary`, text: item.summary },
      { id: `prior:${item.index}:ending`, text: item.endingState },
      { id: `prior:${item.index}:tail`, text: item.tail }
    )
  }
  for (const invention of approvedInventions.filter(item => item.chapterIndex < chapterIndex)) {
    sources.push({ id: invention.id, text: invention.quote })
  }
  return {
    chapterIndex,
    sources,
    ids: new Set(sources.map(item => item.id)),
    normalizedCorpus: normalizeQuote(sources.map(item => item.text).join('\n'))
  }
}

export function validateChapterClaims(
  claims: unknown,
  chapterText: string,
  index: AuthorityIndex
): StructuredValidationIssue[] {
  const issues: StructuredValidationIssue[] = []
  if (!Array.isArray(claims)) {
    return [{ path: '$.claims', message: '必须是数组；无申报时输出空数组' }]
  }
  const normalizedText = normalizeQuote(chapterText)
  claims.forEach((claim, position) => {
    const path = `$.claims[${position}]`
    if (!claim || typeof claim !== 'object' || Array.isArray(claim)) {
      issues.push({ path, message: '必须是对象' })
      return
    }
    const item = claim as Record<string, unknown>
    if (typeof item.quote !== 'string' || !item.quote.trim()) {
      issues.push({ path: `${path}.quote`, message: '必须是非空字符串' })
    } else if (!normalizedText.includes(normalizeQuote(item.quote))) {
      issues.push({ path: `${path}.quote`, message: '引证必须逐字出现在正文中，不得改写或概述' })
    }
    if (!CLAIM_CATEGORIES.includes(item.category as ClaimCategory)) {
      issues.push({ path: `${path}.category`, message: `类别必须是：${CLAIM_CATEGORIES.join('、')}` })
    }
    if (!Array.isArray(item.sourceRefs) || item.sourceRefs.some(ref => typeof ref !== 'string')) {
      issues.push({ path: `${path}.sourceRefs`, message: '必须是字符串数组' })
      return
    }
    const refs = item.sourceRefs as string[]
    const invalid = refs.filter(ref => !index.ids.has(ref))
    if (invalid.length > 0) {
      issues.push({ path: `${path}.sourceRefs`, message: `引用了权威索引中不存在的来源：${invalid.join('、')}` })
    }
    if (item.newInvention === true && refs.length > 0) {
      issues.push({ path: `${path}.sourceRefs`, message: 'new-invention 申报不得携带来源；有来源就不是新发明' })
    }
    if (item.newInvention !== true && refs.length === 0) {
      issues.push({ path: `${path}.sourceRefs`, message: '非新发明申报必须至少给出一个权威来源 id' })
    }
  })
  return issues
}

export function reconcileChapterClaims(input: {
  chapterIndex: number
  writerClaims: ChapterClaim[]
  extracted: GroundingExtractedClaim[]
  index: AuthorityIndex
}): ClaimReconciliation {
  const findings: SpikeFinding[] = []
  const pendingInventions: PendingInvention[] = []
  const declaredInventions = input.writerClaims.filter(claim => claim.newInvention === true)
  const matchesInvention = (quote: string) => declaredInventions
    .some(claim => quotesOverlap(claim.quote, quote))

  for (const claim of input.extracted) {
    if (claim.verdict === 'sourced') {
      const invalid = claim.sourceRefs.filter(ref => !input.index.ids.has(ref))
      if (invalid.length === 0 && claim.sourceRefs.length > 0) continue
      findings.push({
        severity: 'high',
        code: 'UNVERIFIED_SOURCE_REF',
        evidence: claim.quote,
        message: `凭证官声称有来源，但引用无效：${invalid.join('、') || '（未给出来源）'}`,
        fix: '删除该主张或改为当场可观察事实'
      })
      continue
    }
    if (matchesInvention(claim.quote)) continue
    findings.push({
      severity: 'high',
      code: 'UNDECLARED_UNSOURCED_CLAIM',
      evidence: claim.quote,
      message: `正文包含未申报且无权威来源的具体主张（${claim.note}）`,
      fix: '删除该主张、改为当场可观察事实，或由写作方显式申报为新发明交砚秋裁决'
    })
  }
  for (const claim of declaredInventions) {
    pendingInventions.push({ quote: claim.quote, category: claim.category, note: '写作方申报的新发明' })
  }

  const approved = findings.length === 0
  return {
    review: {
      chapterIndex: input.chapterIndex,
      dimension: 'grounding',
      approved,
      summary: approved
        ? (pendingInventions.length > 0
          ? `凭证对账通过：无来源主张已清零；有 ${pendingInventions.length} 处新发明等待砚秋裁决。`
          : '凭证对账通过：正文具体主张均有权威来源。')
        : `凭证对账发现 ${findings.length} 处无来源主张，必须删除、改写或显式申报为新发明。`,
      findings,
      requiredRevisions: findings.map(item => `${item.fix}：${item.evidence}`),
      globalImpact: '无（本工件由程序对账生成，不含全局视角判断）'
    },
    pendingInventions
  }
}

export function withInventionRemovals(
  decision: ReviewMergeArtifact,
  pendingInventions: PendingInvention[]
): { decision: ReviewMergeArtifact; removedQuotes: string[] } {
  const rulings = decision.inventionRulings ?? []
  const removedQuotes: string[] = []
  const additions: ReviewMergeArtifact['requiredRevisions'] = []
  pendingInventions.forEach((invention, position) => {
    const ruling = rulings.find(item => quotesOverlap(item.quote, invention.quote))
    if (!ruling || ruling.ruling !== 'remove') return
    removedQuotes.push(invention.quote)
    additions.push({
      code: `REMOVE_INVENTION_${position + 1}`,
      target: '完整正文',
      evidence: invention.quote,
      instruction: `删除这处未获采纳的新发明，或改为不承担线索、身份、因果与人物历史功能的当场描写：${invention.quote}`
    })
  })
  if (additions.length === 0) return { decision, removedQuotes }
  return {
    decision: {
      ...decision,
      approved: false,
      summary: `${decision.summary}；另有 ${additions.length} 处新发明被裁定移除，必须返修。`,
      requiredRevisions: [...decision.requiredRevisions, ...additions]
    },
    removedQuotes
  }
}

function quotesOverlap(a: string, b: string): boolean {
  const left = normalizeQuote(a)
  const right = normalizeQuote(b)
  if (!left || !right) return false
  return left.includes(right) || right.includes(left)
}
```

注意：`ReviewMergeArtifact.inventionRulings` 在 Task 2 才加入类型；本任务先在 Task 2 之前无法通过 vue-tsc。**顺序：先写本文件，Task 2 加字段后两个任务一起过类型检查**——或者更稳：本任务临时以 `(decision as ReviewMergeArtifact & { inventionRulings?: ... })` 读取。采用后者可独立通过类型检查：

```ts
const rulings = (decision as ReviewMergeArtifact & {
  inventionRulings?: Array<{ quote: string; ruling: 'adopt' | 'remove'; reason: string }>
}).inventionRulings ?? []
```

（Task 2 给 `ReviewMergeArtifact` 加上 `inventionRulings` 后，把这个断言改回直读 `decision.inventionRulings`。）

- [ ] **Step 4: 跑测试确认通过**

Run: `& "node_modules/.bin/vitest.cmd" run src/runtime/spike/spikeClaimLedger.spec.ts`
Expected: PASS（全部用例绿）

- [ ] **Step 5: 类型检查 + commit**

Run: `& "node_modules/.bin/vue-tsc.cmd" --noEmit` → Expected: 0 错误

```powershell
git add src/runtime/spike/spikeClaimLedger.ts src/runtime/spike/spikeClaimLedger.spec.ts
git commit -F <scratchpad>/msg-task1.txt
# 消息：feat(spike): add claim-source ledger core (authority index, claim validation, reconciliation)
```

---

### Task 2: schema 扩展 — claims 字段、GroundingAuditArtifact、发明裁决

**Files:**
- Modify: `src/runtime/spike/spikeStageSchemas.ts`
- Test: `src/runtime/spike/spikeStageSchemas.spec.ts`（追加用例）

**Interfaces:**
- Consumes: Task 1 的 `ChapterClaim` / `AuthorityIndex` / `PendingInvention` / `GroundingExtractedClaim` / `validateChapterClaims` / `normalizeQuote` / `CLAIM_CATEGORIES`。
- Produces:
  - `ChapterTextArtifact` 新增必填 `claims: ChapterClaim[]`（`RevisionTextArtifact` 继承）。
  - `chapterTextValidator(expectedChapter, expectedTitle, minCharacters?, authority?: AuthorityIndex)` — 传入 authority 时校验 claims；不传时只要求 `claims` 是数组（兼容旧测试逐步迁移）。
  - `revisionTextValidator(expectedChapter, expectedTitle, minCharacters, requiredCodes, authority?, removedQuotes?: string[])` — removedQuotes 中每条引证在返修稿归一化后必须消失。
  - `interface GroundingAuditArtifact { chapterIndex: number; extractedClaims: GroundingExtractedClaim[]; summary: string }`
  - `groundingAuditValidator(expectedChapter: number, index: AuthorityIndex, chapterText: string, forbiddenMarkers: string[]): StructuredValidator<GroundingAuditArtifact>`
  - `ReviewMergeArtifact` 新增可选 `inventionRulings?: Array<{ quote: string; ruling: 'adopt' | 'remove'; reason: string }>`
  - `mergeWithInventionsValidator(expectedChapter: number, pendingInventions: PendingInvention[]): StructuredValidator<ReviewMergeArtifact>` — pending 非空时 rulings 必须按引证重叠恰好覆盖每一项（缺项/多项/重复均拒），pending 为空时 rulings 必须缺省或为空。
  - `withLeakMarkerGuard<T>(validator: StructuredValidator<T>, markers: string[]): StructuredValidator<T>` — 序列化整个工件后命中任一标记即拒绝（试读官与凭证官共用）。

- [ ] **Step 1: 写失败测试（追加到 spikeStageSchemas.spec.ts）**

```ts
import { buildChapterAuthorityIndex } from './spikeClaimLedger'
import {
  groundingAuditValidator,
  mergeWithInventionsValidator,
  withLeakMarkerGuard
} from './spikeStageSchemas'

describe('claims on chapter text artifacts', () => {
  const authority = buildChapterAuthorityIndex(1, [], [])
  const base = {
    chapterIndex: 1, title: '每天生锈的钥匙',
    chapter: '林砚发现钥匙重新生锈。'.repeat(200), summary: '摘要', changes: ['变化']
  }
  it('缺 claims 字段被拒', () => {
    const result = chapterTextValidator(1, '每天生锈的钥匙', 100, authority)(base)
    expect(result.ok).toBe(false)
  })
  it('claims 引用有效来源时通过', () => {
    const result = chapterTextValidator(1, '每天生锈的钥匙', 100, authority)({
      ...base,
      claims: [{ quote: '钥匙重新生锈', category: 'object-origin', sourceRefs: ['fact:rusting-key'] }]
    })
    expect(result.ok).toBe(true)
  })
})

describe('groundingAuditValidator', () => {
  const authority = buildChapterAuthorityIndex(1, [], [])
  const text = '林砚确认钥匙每天清晨重新长出薄锈。'
  const validate = groundingAuditValidator(1, authority, text, ['回声井', '索引合金'])
  it('合法提取通过', () => {
    expect(validate({
      chapterIndex: 1,
      extractedClaims: [{ quote: '钥匙每天清晨重新长出薄锈', category: 'object-origin', verdict: 'sourced', sourceRefs: ['fact:rusting-key'], note: '权威事实' }],
      summary: '正文主张均已核对'
    }).ok).toBe(true)
  })
  it('引证不在正文被拒；sourced 无有效来源被拒；unsourced 携带来源被拒', () => {
    expect(validate({
      chapterIndex: 1,
      extractedClaims: [{ quote: '他用WD-40擦过凹槽', category: 'past-event', verdict: 'unsourced', sourceRefs: [], note: '无来源' }],
      summary: 'x'
    }).ok).toBe(false)
    expect(validate({
      chapterIndex: 1,
      extractedClaims: [{ quote: '钥匙每天清晨重新长出薄锈', category: 'object-origin', verdict: 'sourced', sourceRefs: [], note: 'x' }],
      summary: 'x'
    }).ok).toBe(false)
    expect(validate({
      chapterIndex: 1,
      extractedClaims: [{ quote: '钥匙每天清晨重新长出薄锈', category: 'object-origin', verdict: 'unsourced', sourceRefs: ['fact:rusting-key'], note: 'x' }],
      summary: 'x'
    }).ok).toBe(false)
  })
  it('输出命中泄露标记被拒（杀 globalImpact 泄露路径）', () => {
    expect(validate({
      chapterIndex: 1,
      extractedClaims: [],
      summary: '钥匙由回声井索引合金制成，均有来源'
    }).ok).toBe(false)
  })
})

describe('mergeWithInventionsValidator', () => {
  const pending = [{ quote: '门口的旧风铃', category: 'object-origin' as const, note: '' }]
  const base = { chapterIndex: 1, approved: true, summary: '通过', requiredRevisions: [], retainedStrengths: ['优点'] }
  it('待裁发明必须逐条裁决，缺项被拒', () => {
    expect(mergeWithInventionsValidator(1, pending)(base).ok).toBe(false)
    expect(mergeWithInventionsValidator(1, pending)({
      ...base,
      inventionRulings: [{ quote: '门口的旧风铃', ruling: 'adopt', reason: '无害' }]
    }).ok).toBe(true)
  })
  it('无待裁发明时不得输出 rulings', () => {
    expect(mergeWithInventionsValidator(1, [])({
      ...base,
      inventionRulings: [{ quote: '幻觉', ruling: 'adopt', reason: 'x' }]
    }).ok).toBe(false)
  })
})

describe('withLeakMarkerGuard', () => {
  it('包装后的校验器拦截含泄露标记的输出', () => {
    const inner: StructuredValidator<{ note: string }> = value => ({ ok: true, value: value as { note: string } })
    const guarded = withLeakMarkerGuard(inner, ['活体锚'])
    expect(guarded({ note: '林晚被固定在井底充当活体锚' }).ok).toBe(false)
    expect(guarded({ note: '正常内容' }).ok).toBe(true)
  })
})

describe('revision removedQuotes', () => {
  it('被裁移除的引证仍在返修稿中即拒', () => {
    const validate = revisionTextValidator(1, '每天生锈的钥匙', 100, ['REMOVE_INVENTION_1'], undefined, ['藏青色外套'])
    const artifact = {
      chapterIndex: 1, title: '每天生锈的钥匙',
      chapter: '她穿着藏青色外套离开。'.repeat(60), summary: 'x', changes: ['x'], claims: [],
      revisionReceipts: [{ code: 'REMOVE_INVENTION_1', applied: true, evidence: '已删除外套描写' }]
    }
    expect(validate(artifact).ok).toBe(false)
  })
})
```

（测试文件里现有的 `chapterTextValidator` / `revisionTextValidator` 旧用例需要补 `claims: []` 字段——`claims` 成为必填数组后旧构造对象会失败，逐个补上。）

- [ ] **Step 2: 跑测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/runtime/spike/spikeStageSchemas.spec.ts`
Expected: FAIL（新导出不存在）

- [ ] **Step 3: 实现 schema 扩展**

`spikeStageSchemas.ts` 关键改动：

```ts
import {
  CLAIM_CATEGORIES,
  validateChapterClaims,
  normalizeQuote,
  type AuthorityIndex,
  type ChapterClaim,
  type GroundingExtractedClaim,
  type PendingInvention
} from './spikeClaimLedger'

export interface ChapterTextArtifact {
  chapterIndex: number
  title: string
  chapter: string
  summary: string
  changes: string[]
  claims: ChapterClaim[]
  revisionReceipts?: RevisionReceipt[]
}

export interface ReviewMergeArtifact {
  chapterIndex: number
  approved: boolean
  summary: string
  requiredRevisions: ReviewRevision[]
  retainedStrengths: string[]
  inventionRulings?: Array<{ quote: string; ruling: 'adopt' | 'remove'; reason: string }>
}

export interface GroundingAuditArtifact {
  chapterIndex: number
  extractedClaims: GroundingExtractedClaim[]
  summary: string
}

export function chapterTextValidator(
  expectedChapter: number,
  expectedTitle: string,
  minCharacters = 1200,
  authority?: AuthorityIndex
): StructuredValidator<ChapterTextArtifact> {
  return value => {
    const issues: StructuredValidationIssue[] = []
    const data = expectObject(value, '$', issues)
    if (!data) return failed(issues)
    expectExactNumber(data.chapterIndex, expectedChapter, '$.chapterIndex', issues)
    expectExactString(data.title, expectedTitle, '$.title', issues)
    const effectiveCharacters = typeof data.chapter === 'string' ? data.chapter.replace(/\s/g, '').length : 0
    if (effectiveCharacters < minCharacters) {
      issue(issues, '$.chapter', `正文不得少于 ${minCharacters} 字符，疑似截断或半成品`)
    }
    expectNonEmptyString(data.summary, '$.summary', issues)
    expectStringArray(data.changes, '$.changes', issues, true)
    if (!Array.isArray(data.claims)) {
      issue(issues, '$.claims', '必须是数组；无高风险主张时输出空数组')
    } else if (authority && typeof data.chapter === 'string') {
      issues.push(...validateChapterClaims(data.claims, data.chapter, authority))
    }
    return issues.length > 0 ? failed(issues) : passed(value as ChapterTextArtifact)
  }
}

export function revisionTextValidator(
  expectedChapter: number,
  expectedTitle: string,
  minCharacters: number,
  requiredCodes: string[],
  authority?: AuthorityIndex,
  removedQuotes: string[] = []
): StructuredValidator<RevisionTextArtifact> {
  const validateChapter = chapterTextValidator(expectedChapter, expectedTitle, minCharacters, authority)
  return value => {
    // ……原有回执校验逻辑保持不变，在 issues 收集后追加：
    if (typeof data.chapter === 'string') {
      const normalized = normalizeQuote(data.chapter)
      for (const quote of removedQuotes) {
        if (normalized.includes(normalizeQuote(quote))) {
          issue(issues, '$.chapter', `砚秋已裁定移除的新发明仍在正文中：${quote}`)
        }
      }
    }
    // ……
  }
}

export function groundingAuditValidator(
  expectedChapter: number,
  index: AuthorityIndex,
  chapterText: string,
  forbiddenMarkers: string[]
): StructuredValidator<GroundingAuditArtifact> {
  return withLeakMarkerGuard(value => {
    const issues: StructuredValidationIssue[] = []
    const data = expectObject(value, '$', issues)
    if (!data) return failed(issues)
    expectExactNumber(data.chapterIndex, expectedChapter, '$.chapterIndex', issues)
    expectNonEmptyString(data.summary, '$.summary', issues)
    const normalizedText = normalizeQuote(chapterText)
    if (!Array.isArray(data.extractedClaims)) {
      issue(issues, '$.extractedClaims', '必须是数组；未发现高风险主张时输出空数组')
    } else {
      data.extractedClaims.forEach((claim, position) => {
        const path = `$.extractedClaims[${position}]`
        const item = expectObject(claim, path, issues)
        if (!item) return
        if (typeof item.quote !== 'string' || !normalizedText.includes(normalizeQuote(String(item.quote)))) {
          issue(issues, `${path}.quote`, '引证必须逐字出现在待审正文中')
        }
        if (!CLAIM_CATEGORIES.includes(item.category as never)) {
          issue(issues, `${path}.category`, `类别必须是：${CLAIM_CATEGORIES.join('、')}`)
        }
        if (!['sourced', 'unsourced', 'proposal-as-fact'].includes(String(item.verdict))) {
          issue(issues, `${path}.verdict`, 'verdict 非法')
        }
        const refs = Array.isArray(item.sourceRefs) ? item.sourceRefs.filter((ref): ref is string => typeof ref === 'string') : null
        if (!refs) {
          issue(issues, `${path}.sourceRefs`, '必须是字符串数组')
        } else if (item.verdict === 'sourced') {
          if (refs.length === 0) issue(issues, `${path}.sourceRefs`, 'sourced 判定必须给出至少一个来源 id')
          const invalid = refs.filter(ref => !index.ids.has(ref))
          if (invalid.length > 0) issue(issues, `${path}.sourceRefs`, `引用了权威索引不存在的来源：${invalid.join('、')}`)
        } else if (refs.length > 0) {
          issue(issues, `${path}.sourceRefs`, '非 sourced 判定不得携带来源 id')
        }
        expectNonEmptyString(item.note, `${path}.note`, issues)
      })
    }
    return issues.length > 0 ? failed(issues) : passed(value as GroundingAuditArtifact)
  }, forbiddenMarkers)
}

export function withLeakMarkerGuard<T>(
  validator: StructuredValidator<T>,
  markers: string[]
): StructuredValidator<T> {
  return value => {
    const serialized = JSON.stringify(value)
    const leaked = markers.filter(marker => marker && serialized.includes(marker))
    if (leaked.length > 0) {
      return failed([{ path: '$', message: `输出包含本章不可公开的标记：${leaked.join('、')}；删除全部相关表述` }])
    }
    return validator(value)
  }
}

export function mergeWithInventionsValidator(
  expectedChapter: number,
  pendingInventions: PendingInvention[]
): StructuredValidator<ReviewMergeArtifact> {
  const validateMerge = reviewMergeValidator(expectedChapter)
  return value => {
    const merge = validateMerge(value)
    if (!merge.ok) return merge
    const issues: StructuredValidationIssue[] = []
    const rulings = merge.value.inventionRulings ?? []
    if (pendingInventions.length === 0) {
      if (rulings.length > 0) issue(issues, '$.inventionRulings', '本轮没有待裁新发明，不得输出裁决')
      return issues.length > 0 ? failed(issues) : merge
    }
    rulings.forEach((ruling, position) => {
      if (!['adopt', 'remove'].includes(ruling.ruling)) {
        issue(issues, `$.inventionRulings[${position}].ruling`, '只能是 adopt 或 remove')
      }
      if (typeof ruling.reason !== 'string' || !ruling.reason.trim()) {
        issue(issues, `$.inventionRulings[${position}].reason`, '必须说明裁决理由')
      }
    })
    const matched = new Set<number>()
    for (const invention of pendingInventions) {
      const hit = rulings.findIndex((ruling, position) => !matched.has(position)
        && overlap(ruling.quote, invention.quote))
      if (hit === -1) {
        issue(issues, '$.inventionRulings', `缺少对该新发明的裁决：${invention.quote}`)
      } else {
        matched.add(hit)
      }
    }
    if (matched.size !== rulings.length) {
      issue(issues, '$.inventionRulings', '裁决必须与待裁清单一一对应，不得多裁或重复')
    }
    return issues.length > 0 ? failed(issues) : merge
  }
}

function overlap(a: string, b: string): boolean {
  const left = normalizeQuote(String(a ?? ''))
  const right = normalizeQuote(String(b ?? ''))
  return Boolean(left) && Boolean(right) && (left.includes(right) || right.includes(left))
}
```

同时把 Task 1 里 `withInventionRemovals` 的临时类型断言改回直读 `decision.inventionRulings`。

- [ ] **Step 4: 修旧用例（补 `claims: []`），跑本文件与 Task 1 测试**

Run: `& "node_modules/.bin/vitest.cmd" run src/runtime/spike/spikeStageSchemas.spec.ts src/runtime/spike/spikeClaimLedger.spec.ts`
Expected: PASS。此时 runner/prompts 等下游文件会有类型错误，Task 4/5 修复；**本步不跑 vue-tsc 全量**。

- [ ] **Step 5: commit**

```powershell
git add src/runtime/spike/spikeStageSchemas.ts src/runtime/spike/spikeStageSchemas.spec.ts src/runtime/spike/spikeClaimLedger.ts
git commit -F <scratchpad>/msg-task2.txt
# 消息：feat(spike): add claim declarations, grounding audit schema and invention rulings
```

---

### Task 3: 机械词表闸 + a6 回归 fixture

**Files:**
- Modify: `src/runtime/spike/spikeSample.ts`（`SpikeFact.contradictionMarkers` + key-truth 标注）
- Modify: `src/runtime/spike/spikeMechanicalReview.ts`（两条新闸）
- Create: `src/runtime/spike/__fixtures__/chapter1EditA6.ts`
- Test: `src/runtime/spike/spikeMechanicalReview.spec.ts`（追加）、`src/runtime/spike/spikeSample.spec.ts`（追加）

**Interfaces:**
- Consumes: 现有 `inspectSpikeChapter`；`SpikeMechanicalReviewInput` 新增可选 `approvedInventionQuotes?: string[]`。
- Produces: finding code `UNSOURCED_FOREIGN_TOKEN`（blocker）、`LOCKED_FACT_CONTRADICTION`（blocker）；fixture 导出 `CHAPTER_1_EDIT_A6: string`（幻觉终稿正文原文）。

- [ ] **Step 1: 生成 fixture**

从失败运行的 a6 产物提取 `chapter` 字段生成 fixture 文件：

```powershell
$artifact = Get-Content "D:\Omni-Factory\shared_workspace\novgen_spike\runs\slice05-20260716135904\attempts\chapter-1-edit\slice05-20260716135904-chapter-1-edit-v1-a6.txt" -Raw -Encoding utf8 | ConvertFrom-Json
$escaped = $artifact.chapter -replace '\\', '\\\\' -replace '`', '``'
@"
// 2026-07-16 真实失败运行 slice05-20260716135904 的 chapter-1-edit 终稿（attempt a6）。
// 含七类幻觉事实，用作确定性门禁的回归样本；不得改写正文内容。
export const CHAPTER_1_EDIT_A6 = ``$escaped``
"@ | Out-File -FilePath "src/runtime/spike/__fixtures__/chapter1EditA6.ts" -Encoding utf8
```

生成后打开文件人工核对：反引号模板串完整、`WD-40`、`铜钥匙`、`藏青色外套` 等原文在内、无多余转义。若模板串里出现 `${`，手工改为 `\${`。

- [ ] **Step 2: 写失败测试（追加到 spikeMechanicalReview.spec.ts）**

```ts
import { CHAPTER_1_EDIT_A6 } from './__fixtures__/chapter1EditA6'

describe('claim ledger mechanical gates', () => {
  const wrap = (chapter: string) => ({
    chapterIndex: 1,
    text: { chapterIndex: 1, title: '每天生锈的钥匙', chapter, summary: '摘要', changes: ['变化'], claims: [] },
    prior: []
  })

  it('权威文本没有的拉丁词元被 blocker 拦截（WD-40 回归）', () => {
    const result = inspectSpikeChapter(wrap('他拿出WD-40喷了喷钥匙孔。'))
    expect(result.findings.some(item => item.code === 'UNSOURCED_FOREIGN_TOKEN' && item.severity === 'blocker')).toBe(true)
  })

  it('锁定事实顶撞标记被 blocker 拦截（铜钥匙回归）', () => {
    const result = inspectSpikeChapter(wrap('昨晚亲手除净的那把铜钥匙又生锈了。'))
    expect(result.findings.some(item => item.code === 'LOCKED_FACT_CONTRADICTION' && item.severity === 'blocker')).toBe(true)
  })

  it('a6 幻觉终稿整体过闸必须不通过，且同时命中两个回归编码', () => {
    const result = inspectSpikeChapter(wrap(CHAPTER_1_EDIT_A6))
    expect(result.approved).toBe(false)
    const codes = result.findings.map(item => item.code)
    expect(codes).toContain('UNSOURCED_FOREIGN_TOKEN')
    expect(codes).toContain('LOCKED_FACT_CONTRADICTION')
  })

  it('已 adopt 的新发明词元不被拉丁闸误伤', () => {
    const input = wrap('他检查了那台Kodak旧相机。')
    const result = inspectSpikeChapter({ ...input, approvedInventionQuotes: ['那台Kodak旧相机'] })
    expect(result.findings.some(item => item.code === 'UNSOURCED_FOREIGN_TOKEN')).toBe(false)
  })

  it('铜色光泽类表层描写不触发顶撞闸（防误伤）', () => {
    const result = inspectSpikeChapter(wrap('钥匙泛着均匀的铜色光泽。'))
    expect(result.findings.some(item => item.code === 'LOCKED_FACT_CONTRADICTION')).toBe(false)
  })
})
```

追加到 `spikeSample.spec.ts`：

```ts
it('key-truth 携带材质顶撞标记，且标记不含允许的铜色表层描写', () => {
  const fact = SPIKE_SAMPLE_BOOK.facts.find(item => item.id === 'key-truth')!
  expect(fact.contradictionMarkers).toEqual(expect.arrayContaining(['铜钥匙', '黄铜', '铜制', '铜质', '未氧化的铜']))
  expect(fact.contradictionMarkers).not.toContain('铜色')
})
```

- [ ] **Step 3: 跑测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/runtime/spike/spikeMechanicalReview.spec.ts src/runtime/spike/spikeSample.spec.ts`
Expected: FAIL（fixture 编译错误已在 Step 1 排除；失败原因是新 finding code 不存在 / contradictionMarkers 未定义）

- [ ] **Step 4: 实现**

`spikeSample.ts`：`SpikeFact` 加 `contradictionMarkers?: string[]`；`key-truth` 事实加：

```ts
{ id: 'key-truth', text: '钥匙由回声井索引合金制成，每日生锈是在现实中重新标记被删除者。', locked: true, earliestReaderChapter: null,
  leakMarkers: ['索引合金', '重新标记被删除者', '机制标记', '材质异常'],
  contradictionMarkers: ['铜钥匙', '黄铜', '铜制', '铜质', '未氧化的铜'] }
```

`spikeMechanicalReview.ts`：`SpikeMechanicalReviewInput` 加 `approvedInventionQuotes?: string[]`；`inspectSpikeChapter` 在 `AI_PATTERNS` 循环后追加：

```ts
const foreignAuthority = [
  authorizedPrecisionText(contract.index),
  ...input.prior.flatMap(item => [item.summary, item.endingState, item.tail]),
  ...(input.approvedInventionQuotes ?? [])
].join('\n').toLowerCase()
const foreignTokens = [...new Set(chapter.match(/[A-Za-z][A-Za-z0-9-]*/g) ?? [])]
  .filter(token => !foreignAuthority.includes(token.toLowerCase()))
if (foreignTokens.length > 0) {
  findings.push(finding(
    'blocker',
    'UNSOURCED_FOREIGN_TOKEN',
    foreignTokens.slice(0, 8).join('、'),
    '正文出现权威输入中不存在的拉丁字母词元（品牌、型号或外来标识）',
    '删除该词元或改为权威输入已有的中文表达；确需保留的新发明必须申报并经砚秋采纳'
  ))
}

for (const fact of SPIKE_SAMPLE_BOOK.facts) {
  for (const marker of fact.contradictionMarkers ?? []) {
    if (marker && chapter.includes(marker)) {
      findings.push(finding(
        'blocker',
        'LOCKED_FACT_CONTRADICTION',
        marker,
        `正文把表层细节写死成与锁定事实 ${fact.id} 冲突的假事实`,
        '只描述可观察表象，不断言与锁定真相冲突的材质、来历或机制'
      ))
    }
  }
}
```

注意：a6 fixture 里的 `claims: []` 要求 Task 2 已完成（`ChapterTextArtifact` 有 claims 字段）。

- [ ] **Step 5: 跑测试确认通过 + commit**

Run: `& "node_modules/.bin/vitest.cmd" run src/runtime/spike/spikeMechanicalReview.spec.ts src/runtime/spike/spikeSample.spec.ts`
Expected: PASS

```powershell
git add src/runtime/spike/spikeSample.ts src/runtime/spike/spikeMechanicalReview.ts src/runtime/spike/spikeMechanicalReview.spec.ts src/runtime/spike/spikeSample.spec.ts src/runtime/spike/__fixtures__/chapter1EditA6.ts
git commit -F <scratchpad>/msg-task3.txt
# 消息：feat(spike): add foreign-token and locked-fact contradiction gates with a6 regression fixture
```

---

### Task 4: prompts — 凭证官/试读官知识包裁剪、申报指令、发明裁决段

**Files:**
- Modify: `src/runtime/spike/spikePrompts.ts`
- Test: `src/runtime/spike/spikePrompts.spec.ts`（追加）

**Interfaces:**
- Consumes: Task 1 `AuthorityIndex`、Task 2 `GroundingAuditArtifact` / `PendingInvention`。
- Produces:
  - `buildGroundingRequest(chapterIndex: number, brief: ChapterBriefArtifact, text: ChapterTextArtifact, prior: SpikePriorChapter[], roles: RoleSimulationArtifact[], index: AuthorityIndex, attempt: TaskRequestContext): SubagentStreamRequest`
  - `buildReaderReviewRequest(chapterIndex: number, text: ChapterTextArtifact, prior: SpikePriorChapter[], attempt: TaskRequestContext): SubagentStreamRequest`
  - `buildReviewRequest` 的 `dimension` 参数收窄为 `'continuity' | 'supervision'`（reader/grounding 分支删除）。
  - `buildMergeRequest` / `buildDecisionReconciliationRequest` 末尾新增参数 `pendingInventions: PendingInvention[] = []`。
  - `buildDraftRequest` / `buildEditRequest` / `buildRevisionRequest` 新增参数 `index: AuthorityIndex`（draft 放在 `prior` 后、edit 放在 `roles` 后、revision 放在 `decision` 后），prompt 注入封闭来源集合与申报指令；`chapterTextShape` / `revisionTextShape` 增加 claims 示例。

- [ ] **Step 1: 写失败测试（追加到 spikePrompts.spec.ts）**

```ts
import { buildChapterAuthorityIndex } from './spikeClaimLedger'
import { buildGroundingRequest, buildReaderReviewRequest } from './spikePrompts'

const HIDDEN_STRINGS = ['回声井', '索引合金', '活体锚', '集体遗忘', '缓冲日', '林晚主动把自己从城市记忆中删除']

describe('grounding/reader knowledge packet isolation', () => {
  const index = buildChapterAuthorityIndex(1, [], [])
  const text = {
    chapterIndex: 1, title: '每天生锈的钥匙',
    chapter: '正文', summary: '摘要', changes: ['变化'], claims: []
  }
  const brief = {
    chapterIndex: 1, title: '每天生锈的钥匙', globalPosition: '开篇', objective: '目标',
    openingState: '开', endingState: '合', mustHappen: ['事件'], forbiddenFacts: [],
    characterBoundaries: [{ roleId: 'lin-yan', knows: [], mustNotAssume: [] }],
    foreshadowActions: [], hook: '钩子'
  }
  const attempt = { attemptId: 'a', attemptIndex: 0, plan: { modelRole: 'concierge', kind: 'primary' as const }, validationErrors: [] }

  it('凭证官请求不含锁定结局与隐藏事实', () => {
    const request = buildGroundingRequest(1, brief, text, [], [], index, attempt)
    const serialized = JSON.stringify(request)
    for (const hidden of HIDDEN_STRINGS) expect(serialized).not.toContain(hidden)
    expect(serialized).toContain('fact:rusting-key')
  })

  it('试读官请求只含读者已知，不含契约细节与隐藏事实', () => {
    const request = buildReaderReviewRequest(1, text, [], attempt)
    const serialized = JSON.stringify(request)
    for (const hidden of HIDDEN_STRINGS) expect(serialized).not.toContain(hidden)
    expect(serialized).not.toContain('mustHappen')
  })

  it('史官与校书请求包含封闭来源集合与申报指令', () => {
    const draft = buildDraftRequest(1, brief, [], [], index, attempt)
    expect(JSON.stringify(draft)).toContain('claims')
    expect(JSON.stringify(draft)).toContain('fact:rusting-key')
  })
})
```

（现有 spec 中所有 `buildDraftRequest` / `buildEditRequest` / `buildRevisionRequest` / `buildReviewRequest('reader'/'grounding')` 用例按新签名与新函数迁移；旧 grounding/reader 分支断言删除。）

- [ ] **Step 2: 跑测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/runtime/spike/spikePrompts.spec.ts`
Expected: FAIL（新函数不存在）

- [ ] **Step 3: 实现**

`spikePrompts.ts` 关键新增/修改：

```ts
import type { AuthorityIndex, PendingInvention } from './spikeClaimLedger'
import type { GroundingAuditArtifact } from './spikeStageSchemas'

const CLAIM_INSTRUCTION = [
  'claims 申报义务：正文中凡承担人物旧事、长期习惯与关系、物件来历与材质、身份暗示、精确值、因果结论功能的表述，',
  '必须逐条申报：quote 逐字摘自正文，sourceRefs 只能填【可引用事实来源】中的 id。',
  '无来源但确需保留的表述必须设 newInvention: true 且 sourceRefs 为空，交砚秋裁决；不得默默混入。',
  '无因果日常布景（一次性动作、寻常天气、无线索功能的环境）免申报。无申报时输出空数组。'
].join('')

export function buildGroundingRequest(
  chapterIndex: number,
  brief: ChapterBriefArtifact,
  text: ChapterTextArtifact,
  prior: SpikePriorChapter[],
  roles: RoleSimulationArtifact[],
  index: AuthorityIndex,
  attempt: TaskRequestContext
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  return request(
    '你是听雪庐凭证官。你只知道下方列出的权威来源，此外的设定、结局与未来剧情一概不存在于你的世界。逐句扫描正文中的具体主张（过去事件、习惯关系、物件来历、身份暗示、精确值、因果结论），为每条主张给出 verdict 与来源 id。你不评价文风，不推测全局影响，不替正文补设定。',
    [
      `【可引用事实来源（你的全部世界）】\n${json(index.sources)}`,
      `【本章章纲】\n${json({ ...brief, forbiddenFacts: opaqueFactGuards(chapter.forbiddenFactIds) })}`,
      `【本章角色推演（actions 只是候选行为，不是已发生事实）】\n${json(roles)}`,
      `【已通过章节】\n${json(prior)}`,
      `【待审正文】\n${json({ chapter: text.chapter, summary: text.summary })}`,
      `【输出结构】\n${json(groundingAuditShape(chapterIndex))}`,
      'verdict 规则：能在来源集合中找到支持即 sourced 并给出 id；找不到即 unsourced；把角色候选行为当成已发生事实写的即 proposal-as-fact。非 sourced 判定不得携带来源 id。',
      '普通且不承担线索、身份、因果或人物历史功能的环境点染不必提取。宁可多提取待程序核对，不可漏掉有功能的主张。',
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    12_288
  )
}

export function buildReaderReviewRequest(
  chapterIndex: number,
  text: ChapterTextArtifact,
  prior: SpikePriorChapter[],
  attempt: TaskRequestContext
): SubagentStreamRequest {
  const chapter = requireChapter(chapterIndex)
  const focusName = SPIKE_SAMPLE_BOOK.characters.find(item => item.id === chapter.povCharacterId)?.name ?? chapter.povCharacterId
  return request(
    '你是听雪庐试读官，一名只读过公开正文的中文悬疑网文读者。你不知道任何作者设定、结局或后续剧情。检查正文是否自然可信、值得继续读；重点寻找句意矛盾、证据对象错配、人物突然变笨、无标记视角漂移、重复解释和模板化钩子。',
    [
      `【作品公开前提】\n${SPIKE_SAMPLE_BOOK.title}：${SPIKE_SAMPLE_BOOK.premise}\n${SPIKE_SAMPLE_BOOK.narrative}`,
      `【读者截至本章可知事实】\n${json(readerKnownFacts(chapterIndex))}`,
      `【已通过章节】\n${json(prior)}`,
      `【叙事焦点】\n第三人称限知跟随 ${focusName}。`,
      `【待审正文】\n${json({ chapter: text.chapter, summary: text.summary })}`,
      `【输出结构】\n${json(reviewShape(chapterIndex, 'reader'))}`,
      '必须做五项反向核验：一、每句判断的主语实际看见了什么；二、展示的记录或物件是否真能支持紧随其后的台词；三、同一段前后感知是否自相矛盾；四、正文是否要求读者接受从未展示过的信息；五、章尾是否靠自然变化产生牵引。发现证据成立的问题不得因故事大方向正确而放行。',
      '你只负责审查，当前正文在本 task 内不会变化。approved=true 时 findings 中不得有 blocker/high，requiredRevisions 必须为空。code 按问题语义生成稳定大写下划线编码。',
      repairBlock(attempt)
    ].filter(Boolean).join('\n\n'),
    attempt,
    12_288
  )
}

function groundingAuditShape(chapterIndex: number): GroundingAuditArtifact {
  return {
    chapterIndex,
    extractedClaims: [{
      quote: '正文中逐字出现的具体主张',
      category: 'past-event',
      verdict: 'unsourced',
      sourceRefs: [],
      note: '为何判定该主张需要来源'
    }],
    summary: '本章事实核对结论'
  }
}
```

- `buildReviewRequest`：`dimension` 类型改为 `Exclude<SpikeReviewDimension, 'preflight' | 'reader' | 'grounding'>`，删除 reader/grounding 的 role 文案与专属指令行。
- `buildDraftRequest` / `buildEditRequest` / `buildRevisionRequest`：签名各加 `index: AuthorityIndex`；prompt 增加一段 `【可引用事实来源（封闭集合）】\n${json(index.sources)}`（edit 用它替换现有 `editingAuthority` 段，`editingAuthority` 函数删除）与 `CLAIM_INSTRUCTION`；`chapterTextShape` 增加：

```ts
claims: [{
  quote: '正文中逐字出现的高风险表述',
  category: 'past-event',
  sourceRefs: ['fact:rusting-key'],
  newInvention: false
}]
```

- `buildMergeRequest` / `buildDecisionReconciliationRequest`：末尾加 `pendingInventions: PendingInvention[] = []`；非空时 prompt 追加：

```ts
pendingInventions.length > 0
  ? `【待裁新发明】\n${json(pendingInventions)}\n每一处必须在 inventionRulings 中给出 adopt（采纳为本书事实，此后可被引用）或 remove（责令删除）及理由；裁决数量必须与清单一致。`
  : '本轮没有待裁新发明，不得输出 inventionRulings。'
```

`reviewMergeShape` 在有 pending 时附 `inventionRulings` 示例（给 shape 函数加可选参数 `pendingInventions?: PendingInvention[]`）。

- [ ] **Step 4: 跑测试 + commit**

Run: `& "node_modules/.bin/vitest.cmd" run src/runtime/spike/spikePrompts.spec.ts`
Expected: PASS（runner 仍未迁移，vue-tsc 全量留到 Task 5）

```powershell
git add src/runtime/spike/spikePrompts.ts src/runtime/spike/spikePrompts.spec.ts
git commit -F <scratchpad>/msg-task4.txt
# 消息：feat(spike): isolate grounding/reader knowledge packets and add claim instructions
```

---

### Task 5: runner + DAG 接线 — 对账节点、发明裁决、资产 v2

**Files:**
- Modify: `src/runtime/spike/chapterSpikeDag.ts`（workers 接口 + 3 个对账节点）
- Modify: `src/runtime/spike/spikeChapterRunner.ts`
- Modify: `src/runtime/spike/spikeExperimentRunner.ts`
- Test: `src/runtime/spike/chapterSpikeDag.spec.ts`、`src/runtime/spike/spikeChapterRunner.spec.ts`、`src/runtime/spike/spikeExperimentRunner.spec.ts`（迁移 + 追加）

**Interfaces:**
- Consumes: Task 1-4 全部产物。
- Produces:
  - `ChapterSpikeWorkers` 新增 `groundingReconcile` / `finalGroundingReconcile` / `lastGroundingReconcile`。
  - DAG 节点：`grounding-reconcile`（deps `['grounding']`，label `程序对账：凭证结果`）；`review-merge` deps 中 `grounding` 换成 `grounding-reconcile`；final/last 两轮同构。
  - `RunSpikeChapterOptions` 新增 `approvedInventions?: ApprovedInvention[]`。
  - `SpikeBookAssets`：`schemaVersion: 2`、新增 `approvedInventions: ApprovedInvention[]`；`normalizeSpikeAssets(assets)` 兼容读 v1。
  - `SpikeCommittedChapter` 新增 `claimAudit: ClaimReconciliation`（末轮对账工件，诊断用）。

- [ ] **Step 1: 迁移并追加测试**

`chapterSpikeDag.spec.ts`：fake workers 对象加三个新键；断言节点数 43→46、`review-merge` 依赖含 `grounding-reconcile` 不含 `grounding`。

`spikeChapterRunner.spec.ts` 的 fake executor 迁移要点（按 taskId 后缀路由的分支）：

```ts
// 1) 所有 ChapterTextArtifact 假结果补 claims: []。
// 2) grounding 类 stage（chapter-N-grounding / final-grounding / last-grounding）改返回：
{ chapterIndex, extractedClaims: [], summary: '正文主张均有来源' }
// 3) merge 类 stage 维持 ReviewMergeArtifact；有待裁发明的用例加 inventionRulings。
```

追加三条行为用例：

```ts
it('凭证官提取到未申报的无来源主张时，砚秋裁决被程序强制加入返修', async () => {
  // fake grounding 返回 extractedClaims: [{ quote: <正文中真实存在的句子>, category: 'past-event', verdict: 'unsourced', sourceRefs: [], note: '无来源' }]
  // fake merge 返回 approved: true
  // 断言 review-decision-reconciliation 之后进入 revision 的 decision.approved === false
  // 且 requiredRevisions 含 UNDECLARED_UNSOURCED_CLAIM 生成的条目
})

it('写作方申报 new-invention 且砚秋 adopt 后，提交资产包含 approvedInventions', async () => {
  // fake edit 返回 claims: [{ quote: <正文句>, category: 'object-origin', sourceRefs: [], newInvention: true }]
  // fake merge 返回 inventionRulings: [{ quote: 同上, ruling: 'adopt', reason: '采纳' }]
  // 断言 store 提交的 assets.schemaVersion === 2 且 approvedInventions[0].id === 'invention:1:1'
})

it('砚秋 remove 后返修稿仍含该引证则返修校验失败', async () => {
  // fake merge inventionRulings ruling: 'remove'；fake revision 正文保留该句
  // 断言 revision stage 语义重试后最终 failed
})
```

`spikeExperimentRunner.spec.ts`：断言 `runChapter` 收到 `approvedInventions`（初始为 `[]`；预置含 v1 旧资产时被 normalize 为空数组不抛错）。

- [ ] **Step 2: 跑测试确认失败**

Run: `& "node_modules/.bin/vitest.cmd" run src/runtime/spike/chapterSpikeDag.spec.ts src/runtime/spike/spikeChapterRunner.spec.ts`
Expected: FAIL

- [ ] **Step 3: 实现 DAG 改动**

`chapterSpikeDag.ts`：`ChapterSpikeWorkers` 加三键；节点表改：

```ts
node('grounding', '凭证官事实来源审查', ['edit'], workers.grounding),
node('grounding-reconcile', '程序对账：凭证结果', ['grounding'], workers.groundingReconcile),
node('review-merge', '砚秋汇合审查', ['continuity', 'supervision', 'reader', 'grounding-reconcile'], workers.mergeReviews),
// final 轮：
node('final-grounding-reconcile', '返修后程序对账', ['final-grounding'], workers.finalGroundingReconcile),
node('final-merge', '砚秋第二轮裁决', ['final-continuity', 'final-supervision', 'final-reader', 'final-grounding-reconcile'], workers.finalMergeReviews),
// last 轮：
node('last-grounding-reconcile', '末轮程序对账', ['last-grounding'], workers.lastGroundingReconcile),
node('last-merge', '砚秋最终门禁', ['last-continuity', 'last-supervision', 'last-reader', 'last-grounding-reconcile'], workers.lastMergeReviews),
```

- [ ] **Step 4: 实现 runner 改动**

`spikeChapterRunner.ts` 核心接线（完整模式如下，逐段落实）：

```ts
import {
  buildChapterAuthorityIndex,
  reconcileChapterClaims,
  withInventionRemovals,
  type ApprovedInvention,
  type ClaimReconciliation,
  type PendingInvention
} from './spikeClaimLedger'
import { briefForbiddenMarkers /* 已有 */ } from './spikeSample'

// options 增加 approvedInventions?: ApprovedInvention[]
const authority = buildChapterAuthorityIndex(
  chapter.index, options.prior, options.approvedInventions ?? []
)
const approvedInventionQuotes = (options.approvedInventions ?? []).map(item => item.quote)
const leakMarkers = briefForbiddenMarkers(chapter.index)

// draft：
validate: chapterTextValidator(chapter.index, chapter.title,
  minimumPublishableChapterCharacters(chapter.targetCharacters), authority),
buildRequest: attempt => buildDraftRequest(chapter.index, effectiveBrief(context), roles, options.prior, authority, attempt)

// edit：createSpikeEditedChapterValidator(chapter.index, options.prior, authority, approvedInventionQuotes)
// （spikeRevisionValidator.ts 两个工厂函数各加 authority 与 approvedInventionQuotes 参数，
//   透传给 chapterTextValidator/revisionTextValidator 与 inspectSpikeChapter。）

// grounding 阶段（三轮同构，替换 reviewStage('grounding', ...)）：
const groundingStage = (
  stageId: string,
  sourceStage: 'edit' | 'revision-compliance-repair' | 'second-revision-compliance-repair'
) => async (context: SpikeStageContext) => runStructured({
  stageId,
  objective: '凭证官在章内权威范围内逐句提取具体主张',
  modelRole: 'concierge',
  validate: groundingAuditValidator(
    chapter.index, authority,
    context.get<ChapterTextArtifact>(sourceStage).chapter, leakMarkers
  ),
  buildRequest: attempt => buildGroundingRequest(
    chapter.index, effectiveBrief(context),
    context.get<ChapterTextArtifact>(sourceStage), options.prior,
    chapter.participantIds.map(roleId => context.get<RoleSimulationArtifact>(`role-${roleId}`)),
    authority, attempt
  )
})

// reader 阶段（三轮同构，替换 reviewStage('reader', ...)）：
const readerStage = (
  stageId: string,
  sourceStage: 'edit' | 'revision-compliance-repair' | 'second-revision-compliance-repair'
) => async (context: SpikeStageContext) => runStructured({
  stageId,
  objective: '以纯读者视角审查可信度与追读力',
  modelRole: 'auditor',
  validate: withLeakMarkerGuard(reviewValidator(chapter.index, 'reader'), leakMarkers),
  buildRequest: attempt => buildReaderReviewRequest(
    chapter.index, context.get<ChapterTextArtifact>(sourceStage), options.prior, attempt
  )
})

// 对账 worker（确定性，无模型调用）：
const reconcileStage = (
  stageId: string,
  groundingStageId: string,
  sourceStage: 'edit' | 'revision-compliance-repair' | 'second-revision-compliance-repair'
) => async (context: SpikeStageContext) => ({
  artifact: reconcileChapterClaims({
    chapterIndex: chapter.index,
    writerClaims: context.get<ChapterTextArtifact>(sourceStage).claims,
    extracted: context.get<GroundingAuditArtifact>(groundingStageId).extractedClaims,
    index: authority
  }) satisfies ClaimReconciliation
})
// lastGroundingReconcile 与 last 系列其它 passthrough 一致：
// !needsSecondRevision(context) 时直接返回 context.get('final-grounding-reconcile')

// mergeStage：reviewStages 改为三个模型审查 + 对账工件的 review；
// validate 换 mergeWithInventionsValidator；输出过 withInventionRemovals：
const mergeStage = (stageId, sourceStage, reviewStages, reconcileStageId, finalPass, mechanicalStage?, priorCycle?) =>
  async (context: SpikeStageContext) => {
    const reconciliation = context.get<ClaimReconciliation>(reconcileStageId)
    const reviews = [
      ...reviewStages.map(id => context.get<SpikeReviewArtifact>(id)),
      reconciliation.review
    ]
    const result = await runStructured({
      stageId,
      objective: finalPass ? '砚秋执行章节最终门禁' : '砚秋汇合独立审查',
      modelRole: 'concierge',
      validate: mergeWithInventionsValidator(chapter.index, reconciliation.pendingInventions),
      buildRequest: attempt => buildMergeRequest(
        chapter.index, effectiveBrief(context),
        context.get<ChapterTextArtifact>(sourceStage), reviews, attempt, finalPass,
        mechanicalStage ? context.get<SpikeMechanicalArtifact>(mechanicalStage) : undefined,
        priorCycle?.(context),
        reconciliation.pendingInventions
      )
    })
    const withRemovals = withInventionRemovals(result.artifact, reconciliation.pendingInventions)
    return { ...result, artifact: withRemovals.decision }
  }
// 三处调用改为：
// mergeStage('review-merge', 'edit', ['continuity','supervision','reader'], 'grounding-reconcile', false)
// mergeStage('final-merge', 'revision-compliance-repair', ['final-continuity','final-supervision','final-reader'], 'final-grounding-reconcile', true, 'final-mechanical', ...)
// last-merge 同构（passthrough 分支保持）

// decisionVerification / decisionReconciliation 的 reviews 数组同样把 grounding 原始工件
// 换成对应 reconcile 的 review；reconciliation 的 validate 换 mergeWithInventionsValidator
// 并在 buildDecisionReconciliationRequest 传 pendingInventions，输出同样过 withInventionRemovals。

// revision / compliance-repair / second-revision 的 createSpikeRevisionValidator 调用：
// removedQuotes 从对应轮次 decision 的 REMOVE_INVENTION_n 编码反查 reconcile.pendingInventions：
const removedQuotesFor = (decision: ReviewMergeArtifact, pending: PendingInvention[]): string[] =>
  decision.requiredRevisions
    .filter(item => /^REMOVE_INVENTION_\d+$/.test(item.code))
    .map(item => item.evidence)
// （withInventionRemovals 把 evidence 设为发明原引证，直接取 evidence 即可。）

// commitChapter：
const lastDecision = context.get<ReviewMergeArtifact>('last-merge')
const lastAudit = context.get<ClaimReconciliation>('last-grounding-reconcile')
const currentInventions = currentAssets.approvedInventions ?? []
const adopted = (lastDecision.inventionRulings ?? [])
  .filter(item => item.ruling === 'adopt')
  .map((item, position) => ({
    id: `invention:${chapter.index}:${currentInventions.filter(existing => existing.chapterIndex === chapter.index).length + position + 1}`,
    chapterIndex: chapter.index,
    quote: item.quote,
    reason: item.reason
  }))
// assets: { ...currentAssets, schemaVersion: 2, chapters, approvedInventions: [...currentInventions, ...adopted] }
// SpikeCommittedChapter 增加 claimAudit: lastAudit
```

`spikeExperimentRunner.ts`：

```ts
// runSpikeChapter 调用处：
approvedInventions: normalizeSpikeAssets(state?.assets ?? null)?.approvedInventions ?? [],
// normalizeSpikeAssets 放 spikeChapterRunner.ts 导出：
export function normalizeSpikeAssets(assets: SpikeBookAssets | null): SpikeBookAssets | null {
  if (!assets) return null
  return { ...assets, schemaVersion: 2, approvedInventions: assets.approvedInventions ?? [] }
}
// guarantees 追加一条：
'正文具体主张经写作方申报与凭证官双侧记账，程序逐条核对来源；新发明须经砚秋显式采纳。'
```

- [ ] **Step 5: 跑 spike 全部测试**

Run: `& "node_modules/.bin/vitest.cmd" run src/runtime/spike`
Expected: PASS

- [ ] **Step 6: 全量门禁**

```powershell
& "node_modules/.bin/vitest.cmd" run
& "node_modules/.bin/vue-tsc.cmd" --noEmit
& "node_modules/.bin/vite.cmd" build
cargo test --lib --manifest-path src-tauri/Cargo.toml
```

Expected: 全绿（Rust 不受影响，应维持既有通过数）。

- [ ] **Step 7: commit**

```powershell
git add -A src/runtime/spike src/runtime/subagents
git commit -F <scratchpad>/msg-task5.txt
# 消息：feat(spike): wire claim reconciliation DAG nodes, invention rulings and assets v2
```

---

### Task 6: 文档收口

**Files:**
- Modify: `CLAUDE.md`（「P0 反证」与「你该干什么」两段：记录 claim ledger 已落地、真实重跑待验，不得写成已验收）
- Modify: `docs/superpowers/plans/2026-07-15-novgen-slice-0.5-risk-spike.md`（Task 4 前插入本轮硬门禁说明与链接）

- [ ] **Step 1: 更新两份文档**：CLAUDE.md 的 P0 段追加「代码侧五步已完成（回归样本 / ledger / 凭证官 validator / 知识包裁剪 / 砚秋消费程序工件），真实模型重跑与人工阅读未完成前 Slice 0.5 仍不合格」；plan 文件加一行指向本计划与 spec。
- [ ] **Step 2: commit**

```powershell
git add CLAUDE.md docs/superpowers/plans/2026-07-15-novgen-slice-0.5-risk-spike.md
git commit -F <scratchpad>/msg-task6.txt
# 消息：docs(spike): record claim ledger landing status, keep slice 0.5 unaccepted
```

---

### Task 7: 真机重跑第一章（全 MiniMax，用户已批准）

**Files:** 无代码改动；产物在 `D:\Omni-Factory\shared_workspace\novgen_spike\runs\<新 runId>`。

- [ ] **Step 1: 构建并启动**

```powershell
taskkill /IM novgen.exe /F 2>$null
& "node_modules/.bin/vite.cmd" build
cargo build --release --manifest-path src-tauri/Cargo.toml
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9223'
Start-Process "src-tauri\target\release\novgen.exe"
```

- [ ] **Step 2: CDP 打开 `/novgen-spike?autorun=1` 只跑第一章**（连 `http://127.0.0.1:9223/json/list` 取 page target，`Runtime.evaluate` 导航）。DeepSeek 无余额时首个 DeepSeek 请求触发熔断后全链落 MiniMax——预期行为，不需改配。
- [ ] **Step 3: 验收清单**（对照 spec §10）：
  - 新 run 的 `chapter-1-edit` 各 attempt 中，凭证官输出含逐条 extractedClaims 且引证均在正文；
  - 报告无 `UNDECLARED_UNSOURCED_CLAIM` 漏批（有此类 finding 时对应返修真实发生）；
  - 机械闸零拉丁词元、零顶撞标记通过（或拦截后经返修清除）；
  - 凭证官与试读官所有输出不含「回声井 / 索引合金 / 活体锚」等标记；
  - **人工逐段阅读第一章终稿**，确认无凭空新增旧事/习惯/来历——这是最高验收标准，程序绿不算数。
- [ ] **Step 4: 通过后 commit 运行记录说明（CLAUDE.md P0 段更新），把「连续五章」列为下一步**；未通过则按 systematic-debugging 找根因，不加创可贴。

---

## Self-Review 记录

- spec 覆盖：§3 权威索引→Task 1；§4 申报→Task 1/2/4；§5 凭证官（知识包/schema/路由）→Task 4/5（路由靠 `modelRole: 'concierge'` 的既有 attempt 链）；§6 试读官→Task 4/5；§7 对账与砚秋消费→Task 1/5；§8 机械闸→Task 3；§9 资产 v2→Task 5；§10 回归样本→Task 3（词表类）+ Task 1/5（语义类）+ Task 7（真机）；§11 测试→各任务；§13 呈现约束→对账 summary 人话化（Task 1）+ 节点 label 人话化（Task 5），报告不新增术语段。
- 类型一致性：`ClaimReconciliation.review: SpikeReviewArtifact`、merge 消费 `reconciliation.review`、`withInventionRemovals` 的 evidence=发明引证被 `removedQuotesFor` 反查——已对齐。
- 顺序依赖：Task 1 的 `inventionRulings` 读取用临时断言、Task 2 收回；Task 3 的 fixture 依赖 Task 2 的 claims 字段；Task 4/5 之间 runner 类型错误在 Task 5 收口——每个任务结束时自身测试可绿，全量 vue-tsc 在 Task 5 Step 6 统一验证。
