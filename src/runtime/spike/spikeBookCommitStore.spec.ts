import { describe, expect, it } from 'vitest'
import { BookCommitQueue, type BookCommitRequest } from '@/runtime/books/bookCommitQueue'
import { SpikeBookCommitStore, type SpikeFileStorage } from './spikeBookCommitStore'

interface Assets {
  chapter: string
  ledger: { findings: string[] }
}

class MemoryFiles implements SpikeFileStorage {
  readonly data = new Map<string, string>()

  async read(path: string) {
    return this.data.get(path) ?? null
  }

  async write(path: string, content: string) {
    this.data.set(path, content)
  }
}

function request(overrides: Partial<BookCommitRequest<Assets>> = {}): BookCommitRequest<Assets> {
  return {
    idempotencyKey: 'spike-book/run-1/chapter-1/v1',
    bookId: 'spike-book',
    runId: 'run-1',
    taskId: 'chapter-1',
    taskVersion: 1,
    baseVersion: 0,
    lockVersion: 0,
    instructionVersion: 0,
    assets: { chapter: '第一章正文', ledger: { findings: [] } },
    createdAt: '2026-07-15T00:00:00.000Z',
    ...overrides
  }
}

describe('SpikeBookCommitStore', () => {
  it('把章节、台账、版本和回执作为一个可见状态提交', async () => {
    const files = new MemoryFiles()
    const store = new SpikeBookCommitStore<Assets>(files, { now: () => '2026-07-15T01:00:00.000Z' })
    await store.initializeBook({
      bookId: 'spike-book',
      activeRunId: 'run-1',
      version: 0,
      lockVersion: 0,
      instructionVersion: 0
    })
    const queue = new BookCommitQueue(store)

    const result = await queue.enqueue(request())
    const state = await store.readBookState('spike-book')

    expect(result.status).toBe('committed')
    expect(state?.snapshot.version).toBe(1)
    expect(state?.assets?.chapter).toBe('第一章正文')
    expect(state?.assets?.ledger.findings).toEqual([])
    expect(state?.receipts[request().idempotencyKey].version).toBe(1)
    expect(state?.history).toHaveLength(1)
  })

  it('应用重建后仍能按回执识别重复提交', async () => {
    const files = new MemoryFiles()
    const firstStore = new SpikeBookCommitStore<Assets>(files)
    await firstStore.initializeBook({
      bookId: 'spike-book',
      activeRunId: 'run-1',
      version: 0,
      lockVersion: 0,
      instructionVersion: 0
    })
    await new BookCommitQueue(firstStore).enqueue(request())

    const restoredStore = new SpikeBookCommitStore<Assets>(files)
    const result = await new BookCommitQueue(restoredStore).enqueue(request())

    expect(result.status).toBe('already-committed')
    expect(result.receipt?.version).toBe(1)
  })

  it('发布时再次比较快照，拒绝 staging 后发生的版本变化', async () => {
    const files = new MemoryFiles()
    const store = new SpikeBookCommitStore<Assets>(files)
    await store.initializeBook({
      bookId: 'spike-book',
      activeRunId: 'run-1',
      version: 0,
      lockVersion: 0,
      instructionVersion: 0
    })
    const pending = request()
    const candidate = await store.stageCandidate(pending)
    const raw = JSON.parse(files.data.get('novgen_spike/books/spike-book/state.json')!)
    raw.snapshot.instructionVersion = 1
    files.data.set('novgen_spike/books/spike-book/state.json', JSON.stringify(raw))

    await expect(store.publishCandidate({
      request: pending,
      candidate,
      expected: {
        bookId: 'spike-book',
        activeRunId: 'run-1',
        version: 0,
        lockVersion: 0,
        instructionVersion: 0
      },
      nextVersion: 1
    })).rejects.toEqual(expect.objectContaining({
      conflicts: ['instructions-changed']
    }))
  })

  it('候选文件保留 prepared/committed 状态供崩溃诊断', async () => {
    const files = new MemoryFiles()
    const store = new SpikeBookCommitStore<Assets>(files)
    await store.initializeBook({
      bookId: 'spike-book',
      activeRunId: 'run-1',
      version: 0,
      lockVersion: 0,
      instructionVersion: 0
    })
    await new BookCommitQueue(store).enqueue(request())

    const candidateRaw = [...files.data.entries()].find(([path]) => path.includes('/candidates/'))?.[1]
    expect(JSON.parse(candidateRaw!).status).toBe('committed')
  })

  it('拒绝可能逃逸实验目录的 bookId', async () => {
    const store = new SpikeBookCommitStore<Assets>(new MemoryFiles())
    await expect(store.initializeBook({
      bookId: '../official',
      activeRunId: 'run-1',
      version: 0,
      lockVersion: 0,
      instructionVersion: 0
    })).rejects.toThrow('unsafe')
  })
})
