import { formatTomatoScoreDimensions } from '../tomato'

export interface OutlineMeta {
  genre?: string
  tone?: string
  targetChapters?: number
  profileBlock?: string
}

export interface RoundRecord {
  round: number
  score: number
  auditorVerdict: string
}

export function buildArchitectPrompt(
  seed: string,
  currentVersion: string,
  criticHistory: string[],
  meta: OutlineMeta = {}
): string {
  const historyText = criticHistory.length
    ? criticHistory.map((h, i) => `## 第${i + 1}次审稿意见\n${h}`).join('\n\n---\n\n')
    : ''
  const genre = meta.genre || ''
  const tone = meta.tone || ''
  const targetChapters = meta.targetChapters || 100
  const profileBlock = meta.profileBlock?.trim() ? `\n${meta.profileBlock.trim()}\n` : ''

  return `原始灵感种子：${seed}

项目元数据：
- 题材：${genre}
- 基调：${tone}
- 目标总章节数：${targetChapters} 章
${profileBlock}

当前大纲版本：
${currentVersion}

${historyText ? `审稿意见（必须逐条回应并修改）：\n${historyText}\n\n` : ''}请针对上述审稿意见，对大纲进行实质性修改。要求：
- 逐条回应审稿的每个批评点
- 输出完整的修改后网文大纲（番茄小说风格，不是只说改了哪里）
- 必须包含：主角金手指、升级/打脸节奏、每卷下的具体章节规划（标题、摘要、钩子、爽点）
- 修改必须有实质内容，不能只是表面调整
- 不要询问，直接输出完整新版本`
}

export function buildCriticPrompt(architectContent: string, round: number): string {
  return `【第${round}轮审稿任务 · 网文方向】

以下是编剧提交的网文大纲，请进行最严苛的审查（目标平台：番茄小说）：

${architectContent}

审查维度（每个 0-20 分，满分 100）：
${formatTomatoScoreDimensions()}

审查要求：
- 找出所有问题，包括致命问题和细节问题
- 每个维度给出 0-20 分的评分
- 必须在最后一行输出：【总分：XX/100】（XX 为五个维度之和）
- 评分标准严格：90 分以上代表几乎完美，普通大纲应在 60-80 分区间
- 禁止和稀泥，禁止夸奖，只找问题

输出格式（严格遵守）：
## 爽点节奏（XX/20）
（批评内容）

## 金手指设计（XX/20）
（批评内容）

## 番茄适配度（XX/20）
（批评内容）

## 剧情逻辑（XX/20）
（批评内容）

## 钩子质量（XX/20）
（批评内容）

## 修改要求
（列出编剧必须修改的具体问题）

【总分：XX/100】`
}

export function buildAuditorPrompt(
  round: number,
  seed: string,
  architectContent: string,
  criticContent: string,
  score: number,
  allRounds: RoundRecord[] = []
): string {
  const roundsText = allRounds.length
    ? allRounds.map(r => `第${r.round}轮：分数${r.score} | 判定${r.auditorVerdict}`).join('\n')
    : ''
  return `【第${round}轮 · 监制质检报告】

原始灵感种子：${seed}

${roundsText ? `历史记录：\n${roundsText}\n` : ''}编剧大纲（${architectContent.length}字）：
${architectContent}

审稿报告（${criticContent.length}字）：
${criticContent}

审稿评分：${score}/100

请完成以下五项检查，并在末尾输出判定：

**第一项：工作流程健康检查**
- 编剧输出是否完整（>500字）？
- 审稿输出是否完整（>200字）？
- 是否有明显中断迹象？

**第二项：审稿90分真实性核查**（仅当score≥90时执行）
- 随机抽取大纲中3个场景，验证逻辑自洽性
- 检查角色行为是否与设定矛盾（OOC）
- 若发现逻辑问题或OOC，推翻审稿评分

**第三项：互夸检测**
- 统计审稿报告中正面词（"很好"/"不错"/"有创意"）与批评词（"但是"/"问题"/"不足"）比例
- 正面词 > 批评词30% → 互夸成立

**第四项：审稿打分质量检查**
- 分项打分与总体分是否矛盾？
- 是否在回避尖锐问题？

**第五项：灵感偏离度检查**
- 大纲是否保留原始灵感的核心元素（主题/核心冲突/世界观基底）？
- 完全跑偏（核心全部消失）→ RETRY_ARCHITECT
- 允许发散，但核心必须存在

输出格式（末尾必须包含其一）：
【判定：PASS】（五项全部✅）
【判定：RETRY_CRITIC】（互夸成立或乱打分）
【判定：RETRY_ARCHITECT】（灵感严重偏离或编剧质量问题）
【判定：ABORT】（仅当连续3轮无任何改善时）`
}

export function parseScore(text: string): number {
  // 优先匹配强制格式：【总分：XX/100】
  const forced = text.match(/【总分[：:]\s*(\d+)\s*\/\s*100】/)
  if (forced) {
    const n = parseInt(forced[1])
    if (n >= 0 && n <= 100) return n
  }
  // 网文五维度求和（0-20）
  const webDimPatterns = [
    /##\s*爽点节奏[（(]\s*(\d+)\s*\/\s*20[）)]/,
    /##\s*金手指设计[（(]\s*(\d+)\s*\/\s*20[）)]/,
    /##\s*番茄适配度[（(]\s*(\d+)\s*\/\s*20[）)]/,
    /##\s*剧情逻辑[（(]\s*(\d+)\s*\/\s*20[）)]/,
    /##\s*钩子质量[（(]\s*(\d+)\s*\/\s*20[）)]/,
  ]
  const webDims = webDimPatterns.map(p => {
    const m = text.match(p)
    return m ? parseInt(m[1]) : null
  })
  if (webDims.every(d => d !== null)) {
    const sum = webDims.reduce((a, b) => a! + b!, 0)!
    if (sum >= 0 && sum <= 100) return sum
  }
  // 旧版四维度求和（兼容旧 prompt / 历史数据）：## 角色人设（XX/25）等
  const dimPatterns = [
    /##\s*角色人设[（(]\s*(\d+)\s*\/\s*25[）)]/,
    /##\s*剧情逻辑[（(]\s*(\d+)\s*\/\s*25[）)]/,
    /##\s*节奏结构[（(]\s*(\d+)\s*\/\s*25[）)]/,
    /##\s*创意新颖度[（(]\s*(\d+)\s*\/\s*25[）)]/,
  ]
  const dims = dimPatterns.map(p => {
    const m = text.match(p)
    return m ? parseInt(m[1]) : null
  })
  if (dims.every(d => d !== null)) {
    const sum = dims.reduce((a, b) => a! + b!, 0)!
    if (sum >= 0 && sum <= 100) return sum
  }
  // 严格兜底：只匹配【总分：XX】或【总分：XX分】（前面有【的才算）
  const strictPatterns = [
    /【总分[：:]\s*(\d+)\s*】/,
    /【总分[：:]\s*(\d+)\s*分/,
  ]
  for (const p of strictPatterns) {
    const m = text.match(p)
    if (m) {
      const n = parseInt(m[1])
      if (n >= 0 && n <= 100) return n
    }
  }
  return 0
}
