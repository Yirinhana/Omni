// 世界构建师 prompt —— 一句话种子扩展成结构化设定圣经。
//
// 用在自动模式（`useAutoNovel.ts`）：如果 studio_bible.json 不存在，
// 就跑一次 worldbuilder，让 LLM 把一句话故事扩成 6 段圣经。

export function buildWorldbuilderSystemPrompt(): string {
  return `你是资深网文世界构建师。
输入：一句话故事种子 + 题材 / 基调 / 主题。
输出：严格 JSON 对象，把种子扩展成可以支撑长篇小说的核心设定圣经。

JSON schema（严格遵守，不要 markdown 代码块）：
{
  "worldRules": [
    { "name": "规则名（短语）", "content": "规则详细描述（60-150字）" }
  ],
  "characters": [
    { "name": "人物名", "content": "身份+性格+动机+说话方式（60-150字）" }
  ],
  "factions": [
    { "name": "势力名", "content": "立场+目标+核心成员（40-100字）" }
  ],
  "objects": [
    { "name": "物品名", "content": "来历+能力+持有者（40-100字）" }
  ],
  "continuity": [
    { "name": "约束一句话摘要", "content": "不可推翻的既定事实（30-80字）" }
  ],
  "timeline": [
    { "name": "事件名", "content": "时间+地点+主要人物+影响（40-100字）" }
  ]
}

要求：
- worldRules 至少 3 条（力量体系、社会秩序、宇宙观各一）
- characters 至少 3 人（主角必须写；反派或关键配角至少 2 人）
- factions 至少 2 个（哪怕是"江湖散人 vs 官方"这种粗粒度也要写）
- objects 至少 2 个（金手指、关键遗物、任务道具等）
- continuity 至少 2 条（例：主角失忆无法恢复、某人已死不可复生）
- timeline 至少 3 条（故事开始前的关键节点）

严禁：
- 输出 markdown ('\`\`\`json' 或 '\`\`\`') 包装
- 输出解释性文字
- 编造与种子相矛盾的内容（例：种子说"雪山"就不要写"沙漠"）
- 段落间空一行（一律紧凑输出）`
}

export function buildWorldbuilderUserPrompt(opts: {
  seedSentence: string
  genre: string
  tone: string
  themes: string
  targetChapters: number
}): string {
  return `一句话故事种子：${opts.seedSentence}

项目元数据：
- 题材：${opts.genre}
- 基调：${opts.tone}
- 主题：${opts.themes}
- 目标章数：${opts.targetChapters}

请为这部作品扩展出核心设定圣经，直接输出符合 schema 的 JSON。`
}
