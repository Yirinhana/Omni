// 工作单：复杂任务的结构化计划（agent 主循环的"规划层"）。
// 分工是刻意的：砚秋（LLM）只负责"立单/调单"，系统负责"勾单"——
// 步骤只在真实工具执行成功后由代码推进，她嘴里说"办完了"不算数。
// 这让"空口应承"从靠正则事后抓，变成有结构化依据可对照：收工时工作单上
// 还有未办步骤，系统就能确定性地驳回她的收口，而不是猜她的措辞。
// 工作单是"本轮任务"级的，不跨会话持久化：用户插话/新指令即作废重立。

export interface PlanStep {
  text: string
  status: 'pending' | 'done'
}

export interface AgentPlan {
  goal: string
  steps: PlanStep[]
  createdAt: string
}

/** 工作单步数上限：超过这个数的"计划"多半是把闲聊当项目管，反而碍事。 */
export const PLAN_STEP_MAX = 8

/** 单步文字长度上限：一步是一句话，不是一段作文。 */
export const PLAN_STEP_TEXT_MAX = 60

/**
 * 校验 update_plan 的参数。steps 传空数组 = 收单（任务收尾/改主意），goal 可省；
 * 立单时 goal 必填、steps 1..PLAN_STEP_MAX 条、每条非空且不超长。
 * 返回 null 表示合法，否则是给人看的错误原因。
 */
export function validatePlanArgs(goal: unknown, steps: unknown): string | null {
  if (!Array.isArray(steps)) return 'update_plan 缺少 steps（字符串数组；传空数组表示收起工作单）'
  if (steps.length === 0) return null
  if (typeof goal !== 'string' || !goal.trim()) return 'update_plan 立工作单时 goal 必填（一句话说清要办成什么）'
  if (steps.length > PLAN_STEP_MAX) return `工作单最多 ${PLAN_STEP_MAX} 步，给的是 ${steps.length} 步——把大步骤合并一下`
  for (const s of steps) {
    if (typeof s !== 'string' || !s.trim()) return '工作单的每一步必须是非空文字'
    if (s.trim().length > PLAN_STEP_TEXT_MAX) return `这一步太长了（>${PLAN_STEP_TEXT_MAX} 字）：${s.trim().slice(0, 20)}…`
  }
  return null
}

/** 立一张新工作单。调用前先过 validatePlanArgs。 */
export function createPlan(goal: string, steps: string[], now = new Date().toISOString()): AgentPlan {
  return {
    goal: goal.trim(),
    steps: steps.map(s => ({ text: (s as string).trim(), status: 'pending' as const })),
    createdAt: now
  }
}

/**
 * 勾单：把第一个未办步骤标为已办（系统在一个工具真实执行成功后调用）。
 * 全部办妥返回 null——调用方据此把工作单清掉，别留在上下文里碍事。
 */
export function advancePlan(plan: AgentPlan): AgentPlan | null {
  const at = plan.steps.findIndex(s => s.status === 'pending')
  if (at < 0) return null
  const steps = plan.steps.map((s, i) => (i === at ? { ...s, status: 'done' as const } : s))
  if (steps.every(s => s.status === 'done')) return null
  return { ...plan, steps }
}

/** 还没办的步骤（收口核验用）。 */
export function pendingSteps(plan: AgentPlan): PlanStep[] {
  return plan.steps.filter(s => s.status === 'pending')
}

/** 渲染进 system prompt 的工作单块：第一个未办步骤标"进行中"，让她每轮都看得见自己在哪。 */
export function formatPlanForPrompt(plan: AgentPlan): string {
  const firstPending = plan.steps.findIndex(s => s.status === 'pending')
  const lines = plan.steps.map((s, i) => {
    const mark = s.status === 'done' ? '已办' : i === firstPending ? '进行中' : '待办'
    return `${i + 1}. 【${mark}】${s.text}`
  })
  return [
    `【当前工作单】目标：${plan.goal}`,
    ...lines,
    '照单推进：每步用真实工具去办，办妥系统会自动勾掉；步骤要调整就用 update_plan 重新立单，全办完或不用办了传空 steps 收单。'
  ].join('\n')
}
