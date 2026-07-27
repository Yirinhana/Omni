// 砚秋主循环（runAgentTurn）的决策规则。
//
// 这些规则原先内联在 3000 行 composable 里，与 13 个互相纠缠的状态标志混在一处，
// 每一条都是真机事故换来的，却一行测试都没有——改任何一条都可能静默破掉另一条。
// 抽成纯函数后，规则本身可被固化；副作用（push 消息、调工具、改 observation）仍留在循环里。

/**
 * 承诺体措辞：她说要办事的语气标记。
 *
 * "这便/这就 + 动词"允许中间插一个副词（这便**一并**办妥 / 这便**先**去搜 / 这就**立刻**改）——
 * 原先要求动词紧贴"这便"，插字变体全部漏网（带自称的"小女子这便…"另有一条兜着，
 * 不带自称的就漏了）。副词用显式白名单而不是通配 `.{0,3}`：通配会把
 * "这便**不**写了"这类拒绝句和"这便**是**办不到的"这类判断句一并吃进去，反而误伤。
 */
const PROMISE_ADVERB = '(?:一并|先|即刻|立刻|马上|亲自|再|就)?'
const PROMISE_RE = new RegExp(
  ['二次确认', '已发起', '正在发起',
    `这[便就]${PROMISE_ADVERB}[去发办试搜重写放改记停]`,
    '已办妥', '已录入', '已记下', '已注入', '已删除', '已归档', '已导出', '已停止', '已暂停',
    '已切换', '已修改', '已更新', '已重写', '马上安排', '稍等片刻', '即刻拟单', '拟单发车',
    '小女子这就', '小女子这便', '再试一回', '这就再', '重新搜', '再搜', '带上', '不再空', '绝不再'
  ].join('|')
)

/** 呈稿等公子过目的措辞：这是合法停点，不是半拉子。 */
const AWAITING_REVIEW_RE = /过目|审阅|请查|检查一遍|点头|瞧瞧|看了再说/

const CEREMONY_RE = /这便|这就|稍候|稍等|马上|立马|接下来|见谅|恕罪|抱歉|失礼|失职|是我的错|知错|补上|赔罪|罪过/

/** 已实质作答的长度线：到这个长度且不带承诺措辞，就算她把事说清楚了。 */
const ANSWERED_IN_TEXT_CHARS = 300
/** 半拉子判定的长度线：超过就当她已实质交代，不再推。 */
const HALF_DONE_MAX_CHARS = 400
const MAX_HALF_DONE_NUDGES = 2
/** 自旋熔断：同一工具同一参数连续这么多次 = 打转。 */
const SPIN_REPEATS = 3

/**
 * 回复是否暗示还有后续工作要做（非 followUp 工具执行完后使用）。
 *
 * v54 双书并发实测补的一条：「落种前先把审批模式切到 auto」——
 * 她切完模式就收口，种子没落，公子得再推一句才发车。
 * "X 前先 Y" 与"先 X 然后 Y"是同一个意思，只是语序不同，原规则只认后者。
 * 要求"前/之前"后面跟着"先"，避免把"比之前干净多了"这类完成体误判成待办。
 */
export function looksLikeHasMoreWork(reply: string): boolean {
  return /再[来接着继续]|下一步|接下来|然后|还[要需要]|稍等|马上/.test(reply)
    || /前[，,]?\s*先|之前\s*[，,]?\s*先/.test(reply)
}

/** 短且带仪式腔 → 压掉不显示（实质内容交给后续的工具卡与总结）。 */
export function isCeremonyReply(text: string): boolean {
  const t = (text || '').trim()
  return t.length > 0 && t.length < 160 && CEREMONY_RE.test(t)
}

/** 同一工具同一参数连续第 SPIN_REPEATS 次 = 在打转（M3 卡壳的典型形态）。 */
export function isSpinning(recentActionKeys: readonly string[], nextKey: string): boolean {
  const priorNeeded = SPIN_REPEATS - 1
  if (recentActionKeys.length < priorNeeded) return false
  return recentActionKeys.slice(-priorNeeded).every(k => k === nextKey)
}

export interface EmptyPromiseInput {
  reply: string
  /** 本轮是否带着上一步的工具结果（= 刚执行完工具的 followUp 轮） */
  hasObservation: boolean
  /** 公子给了行动指令，且链条里至今一个工具都没真调 */
  commandPending: boolean
  /** 她这轮摆了选择卡 */
  hasOptions: boolean
}

export interface EmptyPromiseVerdict {
  /** 宣称要执行操作却没带工具 */
  brokePromise: boolean
  /** 收到明确指令却既没工具也没给选择 */
  dodgedCommand: boolean
  isEmptyPromise: boolean
}

/**
 * 空口应承 / 躲指令判定。
 * followUp 轮不算空口（基于工具结果综合分析是合法收口，即使用了"这便去搜"等措辞）；
 * 但"躲指令"不限轮次——真机实测她在督促轮照样只会鹦鹉学舌。
 */
export function assessEmptyPromise(i: EmptyPromiseInput): EmptyPromiseVerdict {
  const promised = PROMISE_RE.test(i.reply)
  const brokePromise = !i.hasObservation && promised
  const answeredInText = i.reply.length >= ANSWERED_IN_TEXT_CHARS && !promised
  const dodgedCommand = i.commandPending && !i.hasOptions && !answeredInText
  return { brokePromise, dodgedCommand, isEmptyPromise: brokePromise || dodgedCommand }
}

export interface HalfDoneInput {
  hasObservation: boolean
  hasOptions: boolean
  nudgeStreak: number
  reply: string
}

/**
 * 半拉子收口核验：链条中途她说"这便办 X/还要办 X"却没带工具，推她继续。
 * 豁免呈稿等过目（合法停点），最多推 MAX_HALF_DONE_NUDGES 次。
 */
export function shouldNudgeHalfDone(i: HalfDoneInput): boolean {
  if (!i.hasObservation || i.hasOptions) return false
  if (i.nudgeStreak >= MAX_HALF_DONE_NUDGES) return false
  if (i.reply.length >= HALF_DONE_MAX_CHARS) return false
  if (AWAITING_REVIEW_RE.test(i.reply)) return false
  return PROMISE_RE.test(i.reply) || looksLikeHasMoreWork(i.reply)
}

export interface ContinueAfterToolInput {
  reply: string
  /** 工作单上剩余未办步骤数 */
  planLeft: number
  /** 公子这条指令本身是复合多意图 */
  multiIntentCommand: boolean
}

/**
 * 非 followUp 工具执行完后是否再来一轮。
 * 单动作指令办完就收口——不为一句"暂停一下"硬要她再来一轮总结。
 */
export function shouldContinueAfterTool(i: ContinueAfterToolInput): boolean {
  return looksLikeHasMoreWork(i.reply) || i.planLeft > 0 || i.multiIntentCommand
}
