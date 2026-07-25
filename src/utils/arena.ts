// 创意竞技场（G13）结果类型与宽容规整。

export interface ArenaCandidate {
  name: string
  coreDilemma: string
  protagonistGoal: string
  opposition: string
  engine: string
  readerPromise: string
  longevity: string
  risk: string
  strengths: string
  fatalRisk: string
}

export interface ArenaResult {
  finalists: ArenaCandidate[]     // 恰好 3 个
  recommended: number             // finalists 下标 0-2
  rationale: string
}

function coerceCandidate(raw: any): ArenaCandidate | null {
  if (!raw || typeof raw !== 'object') return null
  const name = String(raw.name || '').trim()
  const coreDilemma = String(raw.coreDilemma || '').trim()
  if (!name || !coreDilemma) return null
  return {
    name,
    coreDilemma,
    protagonistGoal: String(raw.protagonistGoal || '').trim(),
    opposition: String(raw.opposition || '').trim(),
    engine: String(raw.engine || '').trim(),
    readerPromise: String(raw.readerPromise || '').trim(),
    longevity: String(raw.longevity || '').trim(),
    risk: String(raw.risk || '').trim(),
    strengths: String(raw.strengths || '').trim(),
    fatalRisk: String(raw.fatalRisk || '').trim()
  }
}

/** 宽容规整：决赛必须恰好 3 个、每个至少有名与核心困境、recommended 必须落在下标内；否则返回 null（上层重试）。 */
export function coerceArenaResult(raw: any): ArenaResult | null {
  if (!raw || typeof raw !== 'object') return null
  if (!Array.isArray(raw.finalists) || raw.finalists.length !== 3) return null
  const finalists = raw.finalists.map(coerceCandidate)
  if (finalists.some((f: ArenaCandidate | null) => f === null)) return null
  const recommended = Number(raw.recommended)
  if (!Number.isInteger(recommended) || recommended < 0 || recommended > 2) return null
  return {
    finalists: finalists as ArenaCandidate[],
    recommended,
    rationale: String(raw.rationale || '').trim()
  }
}

/** 决赛三方向渲染成一句话摘要（日志/砚秋呈现用）。 */
export function formatArenaForLog(result: ArenaResult): string {
  return result.finalists.map((f, i) =>
    `${i + 1}.「${f.name}」${f.coreDilemma.slice(0, 40)}${i === result.recommended ? '（推荐）' : ''}`
  ).join('；')
}
