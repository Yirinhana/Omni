export function buildArchitectUserPrompt(opts: {
  title: string
  genre: string
  tone: string
  themes: string
  targetChapters: number
  seedPrompt: string
  projectProfile?: string
  bible?: string
}): string {
  const projectProfileBlock = opts.projectProfile?.trim()
    ? `\n${opts.projectProfile.trim()}\n`
    : ''
  const bibleBlock = opts.bible?.trim()
    ? `\n【已有设定圣经（须与此一致，不可推翻）】\n${opts.bible.trim()}\n`
    : ''

  return `小说标题：${opts.title}
题材类型：${opts.genre}
基调风格：${opts.tone}
主题标签：${opts.themes}
目标总章节数：${opts.targetChapters} 章
${projectProfileBlock}${bibleBlock}

【核心创意】
${opts.seedPrompt}

【网文要求】
1. 必须设计主角的金手指/系统/特殊能力/升级体系，明确说明能力来源和限制
2. 整体节奏按番茄小说风格：快、爽、情绪强、代入感强
3. 每卷/幕都要有明确的爽点分布和打脸节点
4. 前3章必须出现核心冲突或金手指觉醒，前10章必须出现第一次小高潮
5. 每章标题要符合网文风格（悬念、冲突、爽点），拒绝文艺化标题
6. 反派/路人要有充分的"欠揍"表现，为主角后续打脸铺垫

请直接输出符合上述 schema 的 JSON。`
}

export function buildArchitectSystemPrompt(): string {
  return `You are the Architect agent. Generate a web-novel outline in JSON format for the Chinese "番茄小说" platform.

Output schema (valid JSON only):
{
  "title": "novel title",
  "genre": "selected genre",
  "tone": "selected tone",
  "themes": ["tag1", "tag2"],
  "premise": "core premise including golden finger / power system",
  "power_system": "详细的能力体系/金手指说明",
  "target_chapters": 100,
  "acts": [
    {
      "title": "第一卷：卷标题",
      "summary": "本卷核心剧情和爽点",
      "chapters": [
        {
          "number": 1,
          "title": "章节标题",
          "summary": "本章剧情",
          "hook": "章末钩子/悬念",
          "cool_point": "本章爽点设计"
        }
      ]
    }
  ]
}

Requirements:
- 题材、基调、标签必须和用户需求一致
- premise 必须包含主角的金手指/系统/特殊能力
- power_system 必须说明能力来源、限制、升级路径
- 每章必须有 hook 和 cool_point
- 整体节奏按番茄小说：快节奏、强情绪、强代入、章章有爽点或悬念
- Output ONLY valid JSON, no markdown fences or explanation.`
}
