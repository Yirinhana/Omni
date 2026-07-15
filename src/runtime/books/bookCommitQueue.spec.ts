import { describe, expect, it } from 'vitest'
import {
  BookCommitConflictError,
  BookCommitQueue,
  type BookCommitConflictCode,
  type BookCommitReceipt,
  type BookCommitRequest,
  type BookCommitSnapshot,
  type BookCommitStore,
  type PublishBookCandidateInput,
  type StagedBookCandidate
} from './bookCommitQueue'

interface Assets {
  chapter: string
  ledger: string
}

class MemoryStore implements BookCommitStore<Assets> {
  readonly snapshots = new Map<string, BookCommitSnapshot>()
  readonly receipts = new Map<string, BookCommitReceipt>()
  readonly staged: string[] = []
  readonly discarded: string[] = []
  readonly published: string[] = []
  onPublish?: (input: PublishBookCandidateInput<Assets>) => Promise<void>

  async findReceipt(_bookId: string, key: string) {
    return this.receipts.get(key) ?? null
  }

  async readSnapshot(bookId: string) {
    const snapshot = this.snapshots.get(bookId)
    if (!snapshot) throw new Error(`missing snapshot: ${bookId}`)
    return { ...snapshot }
  }

  async stageCandidate(request: BookCommitRequest<Assets>) {
    const candidate = { ref: `${request.bookId}/${request.idempotencyKey}` }
    this.staged.push(candidate.ref)
    return candidate
  }

  async publishCandidate(input: PublishBookCandidateInput<Assets>) {
    await this.onPublish?.(input)
    const current = this.snapshots.get(input.request.bookId)!
    const conflicts: BookCommitConflictCode[] = []
    if (current.activeRunId !== input.expected.activeRunId) conflicts.push('run-changed' as const)
    if (current.version !== input.expected.version) conflicts.push('version-changed' as const)
    if (current.lockVersion !== input.expected.lockVersion) conflicts.push('locks-changed' as const)
    if (current.instructionVersion !== input.expected.instructionVersion) conflicts.push('instructions-changed' as const)
    if (conflicts.length > 0) throw new BookCommitConflictError(conflicts)

    const receipt = {
      idempotencyKey: input.request.idempotencyKey,
      bookId: input.request.bookId,
      version: input.nextVersion,
      committedAt: '2026-07-15T01:00:00.000Z'
    }
    this.snapshots.set(input.request.bookId, { ...current, version: input.nextVersion })
    this.receipts.set(input.request.idempotencyKey, receipt)
    this.published.push(input.candidate.ref)
    return receipt
  }

  async discardCandidate(candidate: StagedBookCandidate) {
    this.discarded.push(candidate.ref)
  }
}

function request(overrides: Partial<BookCommitRequest<Assets>> = {}): BookCommitRequest<Assets> {
  return {
    idempotencyKey: 'book-1/run-1/chapter-12/v1',
    bookId: 'book-1',
    runId: 'run-1',
    taskId: 'chapter-12',
    taskVersion: 1,
    baseVersion: 7,
    lockVersion: 2,
    instructionVersion: 4,
    assets: { chapter: '正文', ledger: '状态补丁' },
    createdAt: '2026-07-15T00:00:00.000Z',
    ...overrides
  }
}

function seededStore(...books: string[]) {
  const store = new MemoryStore()
  for (const bookId of books) {
    store.snapshots.set(bookId, {
      bookId,
      activeRunId: 'run-1',
      version: 7,
      lockVersion: 2,
      instructionVersion: 4
    })
  }
  return store
}

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>(r => { resolve = r })
  return { promise, resolve }
}

async function waitFor(check: () => boolean) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (check()) return
    await new Promise(resolve => setTimeout(resolve, 0))
  }
  throw new Error('condition was not reached')
}

describe('BookCommitQueue', () => {
  it('同一本书严格串行提交并让后一个请求看到新版本', async () => {
    const store = seededStore('book-1')
    const gate = deferred()
    let publishCount = 0
    store.onPublish = async () => {
      publishCount++
      if (publishCount === 1) await gate.promise
    }
    const queue = new BookCommitQueue(store)

    const first = queue.enqueue(request())
    const second = queue.enqueue(request({
      idempotencyKey: 'book-1/run-1/chapter-13/v1',
      taskId: 'chapter-13',
      baseVersion: 8
    }))

    await waitFor(() => publishCount === 1)
    expect(publishCount).toBe(1)
    gate.resolve()

    expect((await first).receipt?.version).toBe(8)
    expect((await second).receipt?.version).toBe(9)
    expect(store.published).toEqual([
      'book-1/book-1/run-1/chapter-12/v1',
      'book-1/book-1/run-1/chapter-13/v1'
    ])
  })

  it('不同书籍拥有独立队列，可以并行进入发布', async () => {
    const store = seededStore('book-1', 'book-2')
    const gate = deferred()
    const entered: string[] = []
    store.onPublish = async input => {
      entered.push(input.request.bookId)
      if (input.request.bookId === 'book-1') await gate.promise
    }
    const queue = new BookCommitQueue(store)

    const first = queue.enqueue(request())
    const second = queue.enqueue(request({
      idempotencyKey: 'book-2/run-1/chapter-1/v1',
      bookId: 'book-2',
      taskId: 'chapter-1'
    }))

    await waitFor(() => entered.includes('book-2'))
    expect(entered).toContain('book-2')
    expect((await second).status).toBe('committed')
    gate.resolve()
    expect((await first).status).toBe('committed')
  })

  it('run、版本、锁或用户指令变化时在 staging 前拒绝旧结果', async () => {
    const store = seededStore('book-1')
    store.snapshots.set('book-1', {
      bookId: 'book-1',
      activeRunId: 'run-2',
      version: 8,
      lockVersion: 3,
      instructionVersion: 5
    })
    const queue = new BookCommitQueue(store)

    const result = await queue.enqueue(request())

    expect(result.status).toBe('conflict')
    expect(result.conflicts).toEqual([
      'run-changed',
      'version-changed',
      'locks-changed',
      'instructions-changed'
    ])
    expect(store.staged).toEqual([])
  })

  it('同一幂等键已提交时直接返回原回执', async () => {
    const store = seededStore('book-1')
    const prior: BookCommitReceipt = {
      idempotencyKey: request().idempotencyKey,
      bookId: 'book-1',
      version: 8,
      committedAt: '2026-07-15T00:30:00.000Z'
    }
    store.receipts.set(prior.idempotencyKey, prior)
    const queue = new BookCommitQueue(store)

    const result = await queue.enqueue(request())

    expect(result.status).toBe('already-committed')
    expect(result.receipt).toEqual(prior)
    expect(store.staged).toEqual([])
  })

  it('发布响应丢失但回执存在时恢复为成功，不重复提交', async () => {
    const store = seededStore('book-1')
    store.onPublish = async input => {
      const receipt = {
        idempotencyKey: input.request.idempotencyKey,
        bookId: input.request.bookId,
        version: input.nextVersion,
        committedAt: '2026-07-15T01:00:00.000Z'
      }
      store.receipts.set(input.request.idempotencyKey, receipt)
      throw new Error('response lost')
    }
    const queue = new BookCommitQueue(store)

    const result = await queue.enqueue(request())

    expect(result.status).toBe('committed')
    expect(result.recovered).toBe(true)
    expect(store.discarded).toEqual([])
  })

  it('发布失败且没有回执时丢弃候选，失败不会堵住后续请求', async () => {
    const store = seededStore('book-1')
    let fail = true
    store.onPublish = async () => {
      if (fail) {
        fail = false
        throw new Error('disk full')
      }
    }
    const queue = new BookCommitQueue(store)

    const failed = await queue.enqueue(request())
    const next = await queue.enqueue(request({ idempotencyKey: 'retry-key' }))

    expect(failed.status).toBe('failed')
    expect(store.discarded).toEqual(['book-1/book-1/run-1/chapter-12/v1'])
    expect(next.status).toBe('committed')
  })
})
