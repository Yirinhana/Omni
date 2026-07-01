# User-Perspective Gaps

This file tracks the highest-value product gaps from a normal author's point of view.

## Missing Control Surfaces

- Project-level creation settings: target length, genre conventions, tone, forbidden tropes, reader promise, and platform style.
- ~~A persistent setting bible editor for world rules, characters, factions, objects, and continuity constraints.~~ *Done: `StudioBibleEditor.vue` on the /studio page persists `studio_bible.json` with six structured sections (worldRules / characters / factions / objects / continuity / timeline). Each entry has name / tags / free-form content. `formatStudioBibleForPrompt()` in `novelStudioArchitecture.ts` renders the bible for prompt injection (wiring into individual factory prompts is a follow-up).*
- ~~Chapter-level rewrite controls: rewrite from outline, rewrite from current draft, edit manually, approve manually, or send back to planning.~~ *Done: every chapter row in ChapterRenderer now shows a `⋯` action button when it has content or a plan. The menu offers 从细纲重写 / 润色当前草稿 / 手工编辑 / 退回细纲 with per-action confirm dialogs; each snapshots the prior content into `previousContent` so 对比 still works for undo. Manual approve is the existing "通过" button.*
- ~~Visible cost and iteration budget by chapter, not only global token totals.~~ *Done: `projectStore.chapterCostMap` aggregates `chapterUsage[]` by chapter index; ChapterRenderer shows a per-row `¥x.xxxx` badge with call-count tooltip, and the Dashboard adds a "成本 Top 章节" card listing the most expensive five.*
- Manual checkpoints before moving from script to production and from production to publishing.

## Missing Visibility

- A health dashboard showing state file availability, approved chapter count, summary consistency, duplicate titles, and forced approval risk.
- Diff views between generated versions, especially before accepting rewrites or refinements.
- ~~A review queue that ranks chapters by severity instead of leaving users to inspect every chapter manually.~~ *Done: `buildReviewQueue()` in `projectHealth.ts` ranks chapters by forced-approval > empty-approved > error > needs_review > under_review; the health page renders the queue with per-row "去处理" buttons that deep-link `/publishing?chapter=N` and auto-select the chapter on arrival.*
- Clear explanation of whether the system is using direct API role routing or external Agent processes.

## Workflow Risks

- A chapter marked approved should never be treated as healthy unless it has non-empty content, review evidence, and no forced-pass marker.
- Summary and chapter state must stay one-to-one; duplicate summaries contaminate future context.
- Very large target chapter counts should be opt-in and tested with a short pilot run first.
- Automatic chapter reordering or splitting should require user confirmation when it changes published structure.

## Near-Term Product Priorities

1. Keep the project health page visible from the dashboard and top navigation.
2. Add consistency repair actions for duplicated summaries and duplicated titles.
3. ~~Change forced approval into a manual intervention state.~~ *Done: chapters marked via `forceApprove`, intervention `force`, `acceptAudit`, or `auditLoop` timeout now carry a `forcedApproval: { at, reason }` marker. Project health separates them from clean approvals ("章节进度 2/3, 另有 1 章强制通过待复核") and raises a danger finding. Chapter list shows a "待复核" tag on those rows.*
4. Move length and style constraints into a project settings model.
5. ~~Add version comparison before accepting regenerated or refined text.~~ *Done for the publishing factory: every AI/manual rewrite of a chapter snapshots the previous content into `previousContent`; a "对比" button on the chapter list opens a diff modal with rollback + keep-new actions. Still todo: extend the same pattern to the refinery factory.*
