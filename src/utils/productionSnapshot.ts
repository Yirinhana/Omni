// 演绎工厂状态的序列化 / 反序列化。
//
// 从 useProduction.ts 抽出，独立可测试。前端保存/读盘时不再操心
// Map/Object 互转、数字字段类型守卫等细节。

import type { Character, Scene, DialogueMessage, LogEntry, AuditResult, JudgmentEntry } from '@/composables/useProduction'

export type RunningPhase = 'idle' | 'parsing_scenes' | 'creating_characters' | 'narrating' | 'acting' | 'judging'

/**
 * 磁盘上 production_factory_state.json 的形状。历史 JSON 未必带全字段，
 * 反序列化时会用宽容的守卫回退到默认值。
 */
export interface ProductionSnapshot {
  title: string
  characters: Character[]
  dialogueLog: DialogueMessage[]
  scenes: Scene[]
  parsedScenes: Scene[]
  currentSceneIndex: number
  currentEventIndex: number
  /** scene index → 已完成事件数 */
  sceneEventProgress: Record<string, number>
  sceneRetryCount: number
  eventTurnCount: number
  runningPhase: RunningPhase
  judgments: JudgmentEntry[]
  auditResults: AuditResult[]
  savedAt: string
}

/** 保存时用；接受 refs 里的运行时值，产出可写盘的 JSON 字符串。 */
export function serializeProductionSnapshot(state: {
  title: string
  characters: Character[]
  dialogueLog: DialogueMessage[]
  scenes: Scene[]
  parsedScenes: Scene[]
  currentSceneIndex: number
  currentEventIndex: number
  sceneEventProgress: Map<number, number>
  sceneRetryCount: number
  eventTurnCount: number
  runningPhase: RunningPhase
  judgments: JudgmentEntry[]
  auditResults: AuditResult[]
}): string {
  const snapshot: ProductionSnapshot = {
    title: state.title,
    characters: state.characters,
    dialogueLog: state.dialogueLog,
    scenes: state.scenes,
    parsedScenes: state.parsedScenes,
    currentSceneIndex: state.currentSceneIndex,
    currentEventIndex: state.currentEventIndex,
    sceneEventProgress: Object.fromEntries(state.sceneEventProgress),
    sceneRetryCount: state.sceneRetryCount,
    eventTurnCount: state.eventTurnCount,
    runningPhase: state.runningPhase,
    judgments: state.judgments,
    auditResults: state.auditResults,
    savedAt: new Date().toISOString()
  }
  return JSON.stringify(snapshot)
}

/** 从磁盘 JSON 恢复；空/非 JSON/非对象都当成"无状态"返回 null。 */
export function deserializeProductionSnapshot(raw: string): ProductionSnapshot | null {
  if (!raw || raw.trim() === '' || raw.trim() === '{}') return null
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { return null }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const obj = parsed as Record<string, unknown>

  const asArr = <T,>(v: unknown): T[] => Array.isArray(v) ? (v as T[]) : []
  const asNum = (v: unknown, fallback: number): number => typeof v === 'number' && Number.isFinite(v) ? v : fallback
  const asStr = (v: unknown, fallback = ''): string => typeof v === 'string' ? v : fallback

  // sceneEventProgress 可能来自老版 Map、新版 Object，或者压根没有
  const progress: Record<string, number> = {}
  const progRaw = obj.sceneEventProgress
  if (progRaw && typeof progRaw === 'object' && !Array.isArray(progRaw)) {
    for (const [k, v] of Object.entries(progRaw)) {
      const n = typeof v === 'number' ? v : Number(v)
      if (Number.isFinite(n)) progress[k] = n
    }
  }

  const runningPhaseRaw = asStr(obj.runningPhase, 'idle')
  const validPhases: RunningPhase[] = ['idle', 'parsing_scenes', 'creating_characters', 'narrating', 'acting', 'judging']
  const runningPhase = (validPhases as string[]).includes(runningPhaseRaw)
    ? (runningPhaseRaw as RunningPhase)
    : 'idle'

  return {
    title: asStr(obj.title),
    characters: asArr<Character>(obj.characters),
    dialogueLog: asArr<DialogueMessage>(obj.dialogueLog),
    scenes: asArr<Scene>(obj.scenes),
    parsedScenes: asArr<Scene>(obj.parsedScenes),
    currentSceneIndex: asNum(obj.currentSceneIndex, 0),
    currentEventIndex: asNum(obj.currentEventIndex, 0),
    sceneEventProgress: progress,
    sceneRetryCount: asNum(obj.sceneRetryCount, 0),
    eventTurnCount: asNum(obj.eventTurnCount, 0),
    runningPhase,
    judgments: asArr<JudgmentEntry>(obj.judgments),
    auditResults: asArr<AuditResult>(obj.auditResults),
    savedAt: asStr(obj.savedAt)
  }
}

/**
 * 快速判断快照是否值得恢复（拿来做 UI 上"继续演绎"按钮的开关）。
 * 空场景数组 + 空角色数组视为无内容，其它字段的数字默认值不会误触发。
 */
export function hasResumableContent(snap: ProductionSnapshot | null): boolean {
  if (!snap) return false
  return snap.characters.length > 0 || snap.scenes.length > 0 || snap.dialogueLog.length > 0
}
