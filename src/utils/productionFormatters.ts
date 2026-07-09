// 演绎工厂里若干纯函数格式化/分类辅助。
//
// 从 useProduction.ts 抽出，全部无 side-effect、无闭包依赖，方便直接
// 单元测试并在其它演绎相关组件（DirectorControl 视图、未来的 SceneRunner
// 拆包）里复用。

/** 后端 role id → 中文显示名。未知 id 原样返回。 */
export function getAgentDisplayName(agent: string): string {
  const map: Record<string, string> = {
    'Master_Director': '总导演',
    'Actor_A': '演员A',
    'Actor_B': '演员B',
    'Auditor_Prime': '监制',
    'Architect': '编剧',
    'Critic': '审稿',
    'Chronicler': '史官',
    'concierge': '主理人'
  }
  return map[agent] || agent
}

/**
 * 监制打分区间 → CSS class。
 * -1 视为"未评分/无效"，仍归入 low 让 UI 用告警色高亮。
 */
export function auditScoreClass(score: number): string {
  if (score === -1) return 'audit-score-low'
  if (score >= 70) return 'audit-score-high'
  if (score >= 40) return 'audit-score-mid'
  return 'audit-score-low'
}

/**
 * 维度打分（score / maxScore 比率）→ CSS class。maxScore <= 0 视为无效。
 */
export function auditDimScoreClass(score: number, maxScore: number): string {
  const ratio = maxScore > 0 ? score / maxScore : 0
  if (ratio >= 0.7) return 'audit-score-high'
  if (ratio >= 0.4) return 'audit-score-mid'
  return 'audit-score-low'
}

/** 当前本地时间 `HH:mm`，用于日志展示。测试可注入固定 Date。 */
export function getTimestamp(now: Date = new Date()): string {
  const h = now.getHours().toString().padStart(2, '0')
  const m = now.getMinutes().toString().padStart(2, '0')
  return `${h}:${m}`
}

/**
 * 对话消息 role → 显示图标（emoji）。
 * 保留图标以便对话面板一眼识别说话者；未来做全面去 emoji 时会集中改这里。
 */
export function dialogueIcon(role: string): string {
  const icons: Record<string, string> = {
    system: '🎬',
    actor_a: '🎭',
    actor_b: '🎪',
    extra: '👤',
    director: '🎬',
    narrator: '📖',
    character: '👤'
  }
  return icons[role] || '💬'
}
