// 章级情绪落点核销（G7.6 期2）结果类型与解析。
// 只核销不返工：未兑现的拍红标进日志与卷报，正文不动。

export interface EmotionBeatVerdict {
  index: number          // 拍序号（从 1 开始）
  emotion: string        // 该拍声明的情绪目标
  delivered: boolean     // 正文是否兑现
  evidence: string       // 正文原句作证（delivered=true 时必填，8-60 字）
  note: string
  satisfactionType?: string   // 该拍声明的爽点类型（有则是爽点拍）
}

export interface EmotionAuditResult {
  beats: EmotionBeatVerdict[]
  /** 审计员自身失败被降级跳过（结构坏/引证不原文）——红标，正文不受影响 */
  degraded?: boolean
}

function normalizeBeat(value: unknown, chapterText: string): EmotionBeatVerdict | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const index = Number(raw.index)
  const emotion = String(raw.emotion || '').trim()
  const delivered = raw.delivered
  const evidence = String(raw.evidence || '').trim()
  const note = String(raw.note || '').trim()
  if (!Number.isInteger(index) || index < 1 || !emotion || typeof delivered !== 'boolean') return null
  if (delivered) {
    // 兑现必须有原文作证：8-60 字、必须是正文连续子串（防审计员编造证据）
    if (evidence.length < 8 || evidence.length > 60 || !chapterText.includes(evidence)) return null
  }
  const beat: EmotionBeatVerdict = { index, emotion, delivered, evidence, note }
  const st = String(raw.satisfactionType || '').trim()
  if (st) beat.satisfactionType = st
  return beat
}

/**
 * 解析情绪核销 JSON。一拍一条、数量必须与节拍表一致；任一拍结构坏/证据伪造 → 整体不可采信（返回 null）。
 */
export function parseEmotionAudit(value: unknown, chapterText: string, beatCount: number): EmotionAuditResult | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (!Array.isArray(raw.beats) || raw.beats.length !== beatCount || beatCount < 1) return null
  const beats = raw.beats.map(item => normalizeBeat(item, chapterText))
  if (beats.some(b => b === null)) return null
  return { beats: beats as EmotionBeatVerdict[] }
}

export function undeliveredBeats(result: EmotionAuditResult): EmotionBeatVerdict[] {
  return result.beats.filter(b => !b.delivered)
}

/** 爽点配额核销：声明了 satisfactionType 的拍 = 声明的爽点。返回 { declared, delivered }。 */
export function satisfactionTally(result: EmotionAuditResult): { declared: number; delivered: number } {
  const satBeats = result.beats.filter(b => b.satisfactionType)
  return { declared: satBeats.length, delivered: satBeats.filter(b => b.delivered).length }
}
