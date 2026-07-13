// 逐字捕获：定稿设定时，优先取用户亲手贴入的原文，而非让主理人(concierge)复述。
// 长设定（数千字）经 LLM 复述极易截断/改写，破坏"逐字采用"硬约束——故直接从
// 最近的用户消息里取那条最长的（贴入的设定文档远长于"定稿吧"这类指令）。

export interface PickAuthoredSettingOpts {
  /** 主理人在 action 参数里内联传的设定（短设定用）。 */
  inline?: string
  /** 主理人标记"用用户贴的原文"。 */
  fromUserMessage?: boolean
  /** 最近若干条用户消息文本（新→旧或旧→新皆可，只按长度挑）。 */
  recentUserTexts: string[]
  /** 认定为"设定文档"的最小字数，默认 50。 */
  minLen?: number
}

/** 选出要定稿的散文原文。fromUserMessage 或内联为空时，取最近用户消息里最长的一条。 */
export function pickAuthoredSettingText(opts: PickAuthoredSettingOpts): string | null {
  const minLen = opts.minLen ?? 50
  const inline = (opts.inline || '').trim()
  let longest = ''
  for (const t of opts.recentUserTexts) {
    const s = (t || '').trim()
    if (s.length > longest.length) longest = s
  }
  const longEnough = longest.length >= minLen ? longest : ''
  if (opts.fromUserMessage) return longEnough || inline || null
  return inline || longEnough || null
}
