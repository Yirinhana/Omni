import { describe, it, expect } from 'vitest'
import {
  serializeProductionSnapshot,
  deserializeProductionSnapshot,
  hasResumableContent
} from './productionSnapshot'

function baseState() {
  return {
    title: 'demo',
    characters: [],
    dialogueLog: [],
    scenes: [],
    parsedScenes: [],
    currentSceneIndex: 0,
    currentEventIndex: 0,
    sceneEventProgress: new Map<number, number>(),
    sceneRetryCount: 0,
    eventTurnCount: 0,
    runningPhase: 'idle' as const,
    judgments: [],
    auditResults: []
  }
}

describe('serializeProductionSnapshot', () => {
  it('converts sceneEventProgress Map to plain object', () => {
    const state = baseState()
    state.sceneEventProgress.set(0, 3)
    state.sceneEventProgress.set(1, 5)
    const raw = serializeProductionSnapshot(state)
    const obj = JSON.parse(raw)
    expect(obj.sceneEventProgress).toEqual({ '0': 3, '1': 5 })
  })

  it('always stamps savedAt in ISO format', () => {
    const raw = serializeProductionSnapshot(baseState())
    const obj = JSON.parse(raw)
    expect(new Date(obj.savedAt).toString()).not.toBe('Invalid Date')
  })
})

describe('deserializeProductionSnapshot', () => {
  it('returns null for empty or bogus input', () => {
    expect(deserializeProductionSnapshot('')).toBeNull()
    expect(deserializeProductionSnapshot('   ')).toBeNull()
    expect(deserializeProductionSnapshot('{}')).toBeNull()
    expect(deserializeProductionSnapshot('not json')).toBeNull()
    expect(deserializeProductionSnapshot('[1,2,3]')).toBeNull()
  })

  it('round-trips a serialized snapshot with fidelity', () => {
    const state = baseState()
    state.sceneEventProgress.set(2, 7)
    const snap = deserializeProductionSnapshot(serializeProductionSnapshot(state))
    expect(snap).not.toBeNull()
    expect(snap!.title).toBe('demo')
    expect(snap!.sceneEventProgress).toEqual({ '2': 7 })
    expect(snap!.runningPhase).toBe('idle')
  })

  it('fills defaults for missing fields', () => {
    const snap = deserializeProductionSnapshot(JSON.stringify({ title: 'partial' }))
    expect(snap).not.toBeNull()
    expect(snap!.title).toBe('partial')
    expect(snap!.characters).toEqual([])
    expect(snap!.scenes).toEqual([])
    expect(snap!.currentSceneIndex).toBe(0)
    expect(snap!.sceneEventProgress).toEqual({})
  })

  it('coerces sceneEventProgress numeric strings', () => {
    const raw = JSON.stringify({ sceneEventProgress: { '3': '4', '5': 6, '7': 'nope' } })
    const snap = deserializeProductionSnapshot(raw)
    expect(snap!.sceneEventProgress).toEqual({ '3': 4, '5': 6 })  // 'nope' 被丢
  })

  it('clamps invalid runningPhase to idle', () => {
    const raw = JSON.stringify({ runningPhase: 'zombie' })
    const snap = deserializeProductionSnapshot(raw)
    expect(snap!.runningPhase).toBe('idle')
  })

  it('accepts all valid runningPhase values', () => {
    for (const phase of ['idle', 'parsing_scenes', 'creating_characters', 'narrating', 'acting', 'judging']) {
      const snap = deserializeProductionSnapshot(JSON.stringify({ runningPhase: phase }))
      expect(snap!.runningPhase).toBe(phase)
    }
  })
})

describe('hasResumableContent', () => {
  it('is false for null snapshots', () => {
    expect(hasResumableContent(null)).toBe(false)
  })

  it('is false for a truly empty snapshot', () => {
    const snap = deserializeProductionSnapshot(serializeProductionSnapshot(baseState()))
    expect(hasResumableContent(snap)).toBe(false)
  })

  it('is true when characters or scenes or dialogueLog is non-empty', () => {
    const s1 = deserializeProductionSnapshot(JSON.stringify({ characters: [{}] }))
    const s2 = deserializeProductionSnapshot(JSON.stringify({ scenes: [{}] }))
    const s3 = deserializeProductionSnapshot(JSON.stringify({ dialogueLog: [{}] }))
    expect(hasResumableContent(s1)).toBe(true)
    expect(hasResumableContent(s2)).toBe(true)
    expect(hasResumableContent(s3)).toBe(true)
  })
})
