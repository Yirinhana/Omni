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

/**
 * 证据匹配宽容化（真机 v39：13/15 章核销失败——审计员引证时标点/空白常与正文不一致，严格 includes 全灭）。
 * 比较前剥掉全部空白与标点（全半角、引号、破折号一视同仁），只留文字骨架做子串匹配。
 * 防伪造的底线不变：文字骨架仍必须是正文连续子串，编造的人名/事件照样抓得到。
 */
function normalizeForEvidence(text: string): string {
  return text.replace(/[\s，。！？；：（）【】「」『』、—…·“”‘’'",.!?;:()\[\]{}"\-]/g, '')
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
    // 兑现必须有原文作证：8-60 字、归一化后必须是正文连续子串（防审计员编造证据）
    if (evidence.length < 8 || evidence.length > 60) return null
    if (!normalizeForEvidence(chapterText).includes(normalizeForEvidence(evidence))) return null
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

/** parse 返回 null 时给出具体原因（哪一拍、哪种坏）——真机排障用，别再用一句"结构无效"糊弄日志。 */
export function explainEmotionAuditFailure(value: unknown, chapterText: string, beatCount: number): string {
  if (!value || typeof value !== 'object') return '输出不是 JSON 对象'
  const raw = value as Record<string, unknown>
  if (!Array.isArray(raw.beats)) return '缺 beats 数组'
  if (raw.beats.length !== beatCount) return `拍数不符：返回 ${raw.beats.length} 拍 / 节拍表 ${beatCount} 拍`
  for (let i = 0; i < raw.beats.length; i++) {
    const item = raw.beats[i]
    if (!item || typeof item !== 'object') return `第 ${i + 1} 拍不是对象`
    const r = item as Record<string, unknown>
    if (!Number.isInteger(Number(r.index)) || !String(r.emotion || '').trim() || typeof r.delivered !== 'boolean') {
      return `第 ${i + 1} 拍字段缺失/类型错（index/emotion/delivered）`
    }
    if (r.delivered === true) {
      const ev = String(r.evidence || '').trim()
      if (ev.length < 8 || ev.length > 60) return `第 ${i + 1} 拍证据长度 ${ev.length} 字（要求 8-60）`
      if (!normalizeForEvidence(chapterText).includes(normalizeForEvidence(ev))) {
        return `第 ${i + 1} 拍证据不在正文中：「${ev.slice(0, 20)}…」`
      }
    }
  }
  return '未知结构问题'
}

export function undeliveredBeats(result: EmotionAuditResult): EmotionBeatVerdict[] {
  return result.beats.filter(b => !b.delivered)
}

/** 爽点配额核销：声明了 satisfactionType 的拍 = 声明的爽点。返回 { declared, delivered }。 */
export function satisfactionTally(result: EmotionAuditResult): { declared: number; delivered: number } {
  const satBeats = result.beats.filter(b => b.satisfactionType)
  return { declared: satBeats.length, delivered: satBeats.filter(b => b.delivered).length }
}
