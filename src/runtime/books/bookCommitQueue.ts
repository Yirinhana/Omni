export type BookCommitConflictCode =
  | 'run-changed'
  | 'version-changed'
  | 'locks-changed'
  | 'instructions-changed'

export interface BookCommitSnapshot {
  bookId: string
  activeRunId: string
  version: number
  lockVersion: number
  instructionVersion: number
}

export interface BookCommitRequest<TAssets> {
  idempotencyKey: string
  bookId: string
  runId: string
  taskId: string
  taskVersion: number
  baseVersion: number
  lockVersion: number
  instructionVersion: number
  assets: TAssets
  createdAt: string
}

export interface StagedBookCandidate {
  ref: string
}

export interface BookCommitReceipt {
  idempotencyKey: string
  bookId: string
  version: number
  committedAt: string
}

export interface PublishBookCandidateInput<TAssets> {
  request: BookCommitRequest<TAssets>
  candidate: StagedBookCandidate
  expected: BookCommitSnapshot
  nextVersion: number
}

export interface BookCommitStore<TAssets> {
  findReceipt(bookId: string, idempotencyKey: string): Promise<BookCommitReceipt | null>
  readSnapshot(bookId: string): Promise<BookCommitSnapshot>
  stageCandidate(request: BookCommitRequest<TAssets>): Promise<StagedBookCandidate>
  /**
   * Atomically compare `expected`, publish every official asset reference and
   * persist the receipt. A frontend sequence of independent file writes does
   * not satisfy this contract.
   */
  publishCandidate(input: PublishBookCandidateInput<TAssets>): Promise<BookCommitReceipt>
  discardCandidate(candidate: StagedBookCandidate): Promise<void>
}

export interface BookCommitResult {
  status: 'committed' | 'already-committed' | 'conflict' | 'failed'
  receipt?: BookCommitReceipt
  conflicts: BookCommitConflictCode[]
  recovered?: boolean
  error?: string
}

export class BookCommitConflictError extends Error {
  constructor(public readonly conflicts: BookCommitConflictCode[]) {
    super(`book commit conflict: ${conflicts.join(', ')}`)
    this.name = 'BookCommitConflictError'
  }
}

/** Serialize official commits per book while allowing different books to proceed independently. */
export class BookCommitQueue<TAssets> {
  private readonly tails = new Map<string, Promise<void>>()

  constructor(private readonly store: BookCommitStore<TAssets>) {}

  enqueue(request: BookCommitRequest<TAssets>): Promise<BookCommitResult> {
    const previous = this.tails.get(request.bookId) ?? Promise.resolve()
    const result = previous.then(() => this.commit(request))
    const tail = result.then(() => undefined, () => undefined)
    this.tails.set(request.bookId, tail)
    void tail.finally(() => {
      if (this.tails.get(request.bookId) === tail) this.tails.delete(request.bookId)
    })
    return result
  }

  async flush(bookId?: string): Promise<void> {
    if (bookId) {
      await this.tails.get(bookId)
      return
    }
    await Promise.all([...this.tails.values()])
  }

  private async commit(request: BookCommitRequest<TAssets>): Promise<BookCommitResult> {
    if (!request.idempotencyKey.trim()) {
      return { status: 'failed', conflicts: [], error: 'missing idempotency key' }
    }

    try {
      const existing = await this.store.findReceipt(request.bookId, request.idempotencyKey)
      if (existing) return { status: 'already-committed', receipt: existing, conflicts: [] }

      const snapshot = await this.store.readSnapshot(request.bookId)
      const conflicts = compareSnapshot(request, snapshot)
      if (conflicts.length > 0) return { status: 'conflict', conflicts }

      const candidate = await this.store.stageCandidate(request)
      try {
        const receipt = await this.store.publishCandidate({
          request,
          candidate,
          expected: snapshot,
          nextVersion: snapshot.version + 1
        })
        return { status: 'committed', receipt, conflicts: [] }
      } catch (error) {
        // The atomic publish may have committed before its response was lost.
        const recovered = await this.store.findReceipt(request.bookId, request.idempotencyKey).catch(() => null)
        if (recovered) {
          return { status: 'committed', receipt: recovered, conflicts: [], recovered: true }
        }
        await this.store.discardCandidate(candidate).catch(() => undefined)
        if (error instanceof BookCommitConflictError) {
          return { status: 'conflict', conflicts: error.conflicts, error: error.message }
        }
        return { status: 'failed', conflicts: [], error: String(error) }
      }
    } catch (error) {
      return { status: 'failed', conflicts: [], error: String(error) }
    }
  }
}

function compareSnapshot<TAssets>(
  request: BookCommitRequest<TAssets>,
  snapshot: BookCommitSnapshot
): BookCommitConflictCode[] {
  const conflicts: BookCommitConflictCode[] = []
  if (snapshot.activeRunId !== request.runId) conflicts.push('run-changed')
  if (snapshot.version !== request.baseVersion) conflicts.push('version-changed')
  if (snapshot.lockVersion !== request.lockVersion) conflicts.push('locks-changed')
  if (snapshot.instructionVersion !== request.instructionVersion) conflicts.push('instructions-changed')
  return conflicts
}
