// 长篇（100 章 +）自动模式专用 prompt 组。
//
// 拆两级：
//   1. buildVolumeArchitectPrompt  → 只出【卷纲】（5-15 卷，每卷一段话概述）
//   2. buildVolumeChapterExpansionPrompt → 只展开【一卷】的章纲
//   3. buildArchivistPrompt         → 每写完一章，让"档案师"更新世界状态
//
// 目标：让 chronicler 每一章只需要看到"当前卷 + 最近几章 + 世界状态"，
// 不必背下整本书的 400 章大纲，避免上下文爆炸。

// ─── 卷纲阶段 ───────────────────────────────────────────────

export function buildVolumeArchitectSystemPrompt(): string {
  return `你是番茄小说平台的长篇网文总编剧。
输入：一句话故事种子 + 题材 / 基调 / 主题 / 目标章数 / 已有设定圣经。
输出：严格 JSON 对象，先规划【卷纲】（5-15 卷），每卷用一段话概括整卷的开篇、中转、高潮、卷末钩子。不要下钻到章节。

JSON schema（严格遵守，不要 markdown 代码块）：
{
  "title": "作品名",
  "premise": "核心创意（含主角金手指/系统）",
  "power_system": "力量体系说明（可选）",
  "total_target_chapters": 400,
  "volumes": [
    {
      "number": 1,
      "title": "卷标题",
      "chapters_target": 40,
      "opening": "本卷开篇状态（承接上一卷或首卷起点）",
      "midpoint": "本卷中段转折点",
      "climax": "本卷高潮",
      "hook_to_next": "卷末钩子/引向下一卷的悬念",
      "key_characters": ["本卷登场重要角色名"],
      "key_conflicts": ["本卷核心冲突"]
    }
  ]
}

要求：
- volumes 数量根据总章数决定：<100 章 = 3-5 卷；100-300 章 = 5-10 卷；>300 章 = 10-15 卷
- 每卷 chapters_target 之和必须等于 total_target_chapters
- 卷与卷之间必须有明确因果连锁（不是彼此独立的短篇集）
- 每卷都要有金手指相关的成长/突破节点
- 前 1-2 卷要用金手指觉醒 + 首次装逼建立读者黏性
- 中间卷要有一次感情线转折 + 一次重大失去（让主角付代价）
- 末卷指向大终局，但要给读者留想象空间

严禁：
- 输出 markdown ('\`\`\`json' 或 '\`\`\`') 包装
- 输出解释性文字
- volumes 数组为空`
}

export function buildVolumeArchitectUserPrompt(opts: {
  seedSentence: string
  genre: string
  tone: string
  themes: string
  targetChapters: number
  projectProfile: string
  bible: string
}): string {
  const profileBlock = opts.projectProfile.trim()
    ? `\n${opts.projectProfile.trim()}\n`
    : ''
  const bibleBlock = opts.bible.trim()
    ? `\n【已有设定圣经（须严格一致，不可推翻）】\n${opts.bible.trim()}\n`
    : ''
  return `一句话故事种子：${opts.seedSentence}

项目元数据：
- 题材：${opts.genre}
- 基调：${opts.tone}
- 主题：${opts.themes}
- 目标总章数：${opts.targetChapters}
${profileBlock}${bibleBlock}

请直接输出符合 schema 的卷纲 JSON。`
}

// ─── 单卷章节展开 ──────────────────────────────────────────

export function buildVolumeChapterExpansionSystemPrompt(): string {
  return `你是番茄小说平台的资深细纲师。
输入：全书卷纲 + 目标卷的位置 / 章数 / 关键节点，以及已有设定圣经。
输出：严格 JSON 数组，把目标卷展开成完整的章节细纲。每章都有 title / summary / hook / cool_point。

JSON schema：
[
  {
    "number": 1,
    "title": "章节标题（网文风，忌文艺）",
    "summary": "本章核心剧情（80-150字）",
    "hook": "章末钩子/悬念",
    "cool_point": "本章爽点/装逼点"
  }
]

要求：
- 章数必须严格等于目标卷的 chapters_target
- 首章必须承接上一卷卷末钩子（若有）；末章必须导向本卷 hook_to_next
- 中段章要覆盖 midpoint（转折）和 climax（高潮）
- 每章标题 3-8 字，冲突/悬念/爽点导向，忌文艺
- 每章 hook 和 cool_point 都不能空
- 尊重 key_characters 名单，不要凭空引入新的关键角色（次要 NPC 可以）

严禁：
- 输出 markdown 包装
- 输出解释性文字
- 章数与 chapters_target 不符`
}

export function buildVolumeChapterExpansionUserPrompt(opts: {
  bookTitle: string
  volumeAllOutlines: string    // 所有卷纲摘要
  volumeIndex: number          // 0-based
  volumeChaptersTarget: number
  volumeOpening: string
  volumeMidpoint: string
  volumeClimax: string
  volumeHookToNext: string
  keyCharacters: string
  keyConflicts: string
  previousVolumeEnding?: string  // 上一卷末章摘要 + 结尾原文
  usedTitles?: string            // 全书已用章节标题（顿号分隔）
  bible: string
}): string {
  const previousBlock = opts.previousVolumeEnding?.trim()
    ? `\n【上一卷末章（本卷首章必须显式承接——把末章钩子的场景写出来或明确交代其结果，严禁用时间跳跃静默略过）】\n${opts.previousVolumeEnding.trim()}\n`
    : ''
  const usedTitlesBlock = opts.usedTitles?.trim()
    ? `\n【全书已用章节标题（本卷所有标题禁止与之重复，卷内也禁止互相重复）】\n${opts.usedTitles.trim()}\n`
    : ''
  const bibleBlock = opts.bible.trim()
    ? `\n【设定圣经（严格遵守）】\n${opts.bible.trim()}\n`
    : ''
  return `作品：《${opts.bookTitle}》

【全书卷纲摘要】
${opts.volumeAllOutlines}

【目标卷：第 ${opts.volumeIndex + 1} 卷】
- 章数：${opts.volumeChaptersTarget}
- 开篇：${opts.volumeOpening}
- 中转：${opts.volumeMidpoint}
- 高潮：${opts.volumeClimax}
- 卷末钩子：${opts.volumeHookToNext}
- 关键角色：${opts.keyCharacters}
- 核心冲突：${opts.keyConflicts}
${previousBlock}${usedTitlesBlock}${bibleBlock}

请直接输出符合 schema 的 ${opts.volumeChaptersTarget} 章细纲 JSON 数组。`
}

// ─── 档案师（世界状态更新） ────────────────────────────────

export function buildArchivistSystemPrompt(): string {
  return `你是长篇小说的档案师。
输入：当前世界状态摘要（可能为空）+ 刚写完的一章正文 + 章号。
输出：严格 JSON 对象，更新后的世界状态摘要。整份摘要控制在 800-1500 中文字内。

JSON schema：
{
  "characters": {
    "主角名": "当前位置 / 目前状态 / 掌握信息 / 近期心结（一句话）",
    "配角名": "..."
  },
  "factions": {
    "势力名": "当前立场 / 与主角关系 / 剩余关键成员"
  },
  "plot_state": "当前主线走到哪一步（一句话）",
  "unresolved_foreshadowing": ["伏笔条目1（章号+内容）", "伏笔条目2"],
  "resolved_foreshadowing": ["已收的伏笔（章号）"],
  "key_items": {
    "宝物/道具名": "持有者 + 状态"
  },
  "timeline_advance": "距离上次摘要，时间推进了多久（一句话）"
}

要求：
- 保留旧摘要里所有未失效条目，只更新/追加变化
- 【硬上限】整份摘要不得超过 1500 中文字。快超时必须压缩：次要角色合并成一条、
  已了结的事件只留一句结论、多余细节删掉。主线角色和未收伏笔永远保留
- 主要角色不能凭空消失；死亡/离场必须写在状态里（"已在 X 章死亡"）
- 严禁编造章中没提到的事
- 严禁输出 markdown 包装，直接以 { 开头输出 JSON`
}

export function buildArchivistUserPrompt(opts: {
  chapterNumber: number
  chapterTitle: string
  chapterContent: string
  previousWorldState: string
}): string {
  const prevBlock = opts.previousWorldState.trim()
    ? `\n【上一份世界状态摘要】\n${opts.previousWorldState.trim()}\n`
    : '\n【上一份世界状态摘要】\n(本章是首章，尚无摘要)\n'
  return `刚写完的章节：第 ${opts.chapterNumber} 章 《${opts.chapterTitle}》
${prevBlock}
【本章正文】
${opts.chapterContent}

请合并并输出更新后的世界状态摘要 JSON。`
}

// ─── 世界状态 JSON → 给 chronicler 用的文本块 ──────────────

export function formatWorldStateForPrompt(state: unknown): string {
  if (!state || typeof state !== 'object') return ''
  const s = state as any
  const parts: string[] = []
  if (s.plot_state) parts.push(`主线：${s.plot_state}`)
  if (s.characters && typeof s.characters === 'object') {
    const rows = Object.entries(s.characters).map(([k, v]) => `- ${k}：${v}`)
    if (rows.length > 0) parts.push('人物：\n' + rows.join('\n'))
  }
  if (s.factions && typeof s.factions === 'object') {
    const rows = Object.entries(s.factions).map(([k, v]) => `- ${k}：${v}`)
    if (rows.length > 0) parts.push('势力：\n' + rows.join('\n'))
  }
  if (Array.isArray(s.unresolved_foreshadowing) && s.unresolved_foreshadowing.length > 0) {
    parts.push('未收伏笔：\n' + s.unresolved_foreshadowing.map((x: any) => `- ${x}`).join('\n'))
  }
  if (s.key_items && typeof s.key_items === 'object') {
    const rows = Object.entries(s.key_items).map(([k, v]) => `- ${k}：${v}`)
    if (rows.length > 0) parts.push('关键物品：\n' + rows.join('\n'))
  }
  if (s.timeline_advance) parts.push(`时间：${s.timeline_advance}`)
  return parts.join('\n\n')
}
