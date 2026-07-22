// 章级动机审计（软肋②补丁）：每章写完快检一次"行为像不像他的动机"。
// 硬记录、软处置（期 3 再定是否升级为返工闸）——与 chapterPaceCheck 同款日志级。
// 纯字符串 builder（§5.5 不单测）。

export function buildMotivationAuditSystemPrompt(): string {
  return `你是听雪庐动机审校。给你一章正文、本章登场角色的动机卡、本章双边冲突卡。
只审三件事，别的一律不管：
1. 主要角色的关键行为是否服务他自己的 want（表层想要）或 need（深层动机）——找不出动机支撑的重大行为（做决定、动手、表态转向）就是"为剧情打工"。
2. 有没有角色做出违背 redLine（底线）的事——正文里没有任何铺垫就破底线，是高危。
3. 本章冲突是否真的双边都有"想要"在推进——一方全程被动挨打/纯送信息，就是工具人化。
输出：严格 JSON，禁止 markdown，直接以 { 开头。
{ "ok": true|false, "issues": [ {"severity":"高|中|低","who":"角色名或'冲突'","problem":"一句话","quote":"正文原句（≤30字）"} ] }
issues 最多 5 条，quote 必须从正文原样复制。没有问题就 {"ok":true,"issues":[]}，不许为凑数找茬。`
}

export function buildMotivationAuditUserPrompt(opts: {
  chapterText: string
  motivationBlock: string
  conflictSides?: { a: string; b: string }
}): string {
  const cs = opts.conflictSides
    ? `【本章双边冲突卡】\n- 甲方想要：${opts.conflictSides.a}\n- 乙方想要：${opts.conflictSides.b}\n\n`
    : ''
  return `${cs}【登场角色动机卡】\n${opts.motivationBlock || '（本章无动机卡注入）'}\n\n【待审正文】\n${opts.chapterText}\n\n请输出动机审计 JSON。`
}
