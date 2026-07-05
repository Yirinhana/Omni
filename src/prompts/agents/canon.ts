// 故事 Canon 相关 prompt：世界构建师前置定稿 canon + 监制审表。
// 纯字符串 builder（§5.5 不单测）。设计见 specs/2026-07-05-story-canon-design.md。

export function buildCanonSystemPrompt(): string {
  return `你是长篇小说的总设定师。从一句话种子出发，把承重的幕后设定一次性定死，供全书 800 章反复揭示（而非每卷重编）。
输出：严格 JSON 对象，禁止 markdown 代码块，直接以 { 开头。schema：
{
  "familyTree": { "protagonist": "主角全名", "mother": {"name":"唯一母名","note":"一句话"}, "father": {"name":"","note":""}, "relations":[{"who":"角色名","toProtagonist":"关系","note":""}] },
  "characters": [ { "name":"唯一正式名", "aliases":["别名"], "sequence":{"number":27,"title":"称号","faction":"阵营"}, "relationships":[{"who":"洛娅","as":"兄长"}], "motivation":"核心目标/执念，一句话", "secret":"幕后真相" } ],
  "villainPlan": { "who":"反派", "truePlan":"唯一真实计划", "publicCover":"对外伪装说法" },
  "mysteries": [ {"question":"核心谜题","answer":"既定答案","revealBy":"约第X卷"} ],
  "endingDirection": "结局走向一段话"
}
硬规矩：
- 每个角色只有一个 name、一个 sequence.number（序列号是途径类型、不同角色可共享，但同一角色不许多号）。
- 家谱每个亲缘位置只有一个名字。母亲/父亲的名字一旦定下，全书不许改。
- villainPlan.truePlan 唯一，不许后文震荡。
- 覆盖种子里点名的主要角色 + 主角的父母/关键血缘。`
}

export function buildCanonUserPrompt(opts: {
  seedSentence: string; genre: string; tone: string; themes: string; targetChapters: number; bible: string
}): string {
  return `种子：${opts.seedSentence}
题材：${opts.genre} · 基调：${opts.tone} · 主题：${opts.themes} · 目标章数：${opts.targetChapters}
${opts.bible ? `已有设定圣经参考：\n${opts.bible}\n` : ''}
请产出符合 schema 的 pinned canon JSON。`
}

export function buildCanonReviewSystemPrompt(): string {
  return `你是监制，审校故事 canon 表的内部一致性与动机合理性。只看给你的表，不写正文。
检查：
1. 一致性：家谱每个亲缘位置是否唯一；characters 里 name/序列号有无冲突或重复错配；relationships 是否互相打架（A 说 B 是弟弟、B 说 A 是父亲）。
2. 动机合理性：每个角色 motivation 是否自洽、是否与其 faction/relationships/villainPlan 冲突（例：一个"暗中保护主角"的人却属于"要杀主角的阵营"）。
3. 反派计划：villainPlan.truePlan 是否唯一且不与各角色动机打架。
输出：严格 JSON，禁止 markdown。schema：{ "ok": true|false, "issues": [ {"severity":"高|中|低","where":"涉及字段/角色","problem":"一句话","fix":"建议改法"} ] }`
}

export function buildCanonReviewUserPrompt(canonJson: string): string {
  return `待审 canon 表：\n${canonJson}\n\n请输出问题清单 JSON。`
}
