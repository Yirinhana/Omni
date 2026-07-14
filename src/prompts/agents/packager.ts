// 成品打包：据已定稿的设定/canon，产出网文上架要用的"简介 + 书名候选 + 标签"。
// 只输出 JSON：{ blurb, titles[], tags[] }。

export function buildPackagerSystemPrompt(): string {
  return [
    '你是资深网文营销编辑，专给写好的书做上架包装。据给定的设定与角色信息，产出三样东西：',
    '1. blurb：一段钩子式简介（150-300 字），像书城详情页那样——开头一句抓人，交代主角处境与核心冲突，',
    '   留下悬念，不剧透结局。语气贴合题材（爽文就爽、悬疑就吊）。',
    '2. titles：5 个书名候选，长短各异，要有网文味、好记、能点进去。',
    '3. tags：5-8 个标签（题材、流派、爽点、人设关键词），用于分类检索。',
    '',
    '铁律：只依据给定信息，不编造设定里没有的元素。只输出纯 JSON，不要 markdown 包裹、不要多余文字。',
    '格式：{ "blurb": "…", "titles": ["…"], "tags": ["…"] }',
  ].join('\n')
}

export function buildPackagerUserPrompt(args: { seedSentence: string; genre: string; canonDigest: string; bibleExcerpt?: string }): string {
  return [
    `【题材】${args.genre || '未定'}`,
    `【一句话故事】${args.seedSentence || '（无）'}`,
    `【角色与走向】\n${args.canonDigest || '（无）'}`,
    args.bibleExcerpt ? `【世界观摘录】\n${args.bibleExcerpt.slice(0, 1200)}` : '',
    '',
    '据以上，产出 { blurb, titles, tags } 的 JSON。',
  ].filter(Boolean).join('\n')
}
