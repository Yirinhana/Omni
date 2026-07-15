import {
  BookCommitConflictError,
  type BookCommitConflictCode,
  type BookCommitReceipt,
  type BookCommitRequest,
  type BookCommitSnapshot,
  type BookCommitStore,
  type PublishBookCandidateInput,
  type StagedBookCandidate
} from '@/runtime/books/bookCommitQueue'

export interface SpikeFileStorage {
  read(path: string): Promise<string | null>
  write(path: string, content: string): Promise<void>
}

interface SpikeCandidate<TAssets> {
  schemaVersion: 1
  status: 'prepared' | 'committed' | 'discarded'
  request: BookCommitRequest<TAssets>
  updatedAt: string
}

export interface SpikeBookState<TAssets> {
  schemaVersion: 1
  snapshot: BookCommitSnapshot
  assets: TAssets | null
  receipts: Record<string, BookCommitReceipt>
  history: Array<{
    idempotencyKey: string
    taskId: string
    taskVersion: number
    version: number
    committedAt: string
  }>
}

export interface SpikeBookCommitStoreOptions {
  now?: () => string
  root?: string
}

/**
 * Isolated Slice 0.5 store. The complete visible spike book (assets, version,
 * ledger and receipts) lives in one atomically replaced JSON file.
 */
export class SpikeBookCommitStore<TAssets> implements BookCommitStore<TAssets> {
  private readonly now: () => string
  private readonly root: string

  constructor(
    private readonly files: SpikeFileStorage,
    options: SpikeBookCommitStoreOptions = {}
  ) {
    this.now = options.now ?? (() => new Date().toISOString())
    this.root = (options.root ?? 'novgen_spike/books').replace(/[\\/]$/, '')
  }

  async initializeBook(snapshot: BookCommitSnapshot): Promise<SpikeBookState<TAssets>> {
    assertSafeId(snapshot.bookId, 'bookId')
    const existing = await this.readState(snapshot.bookId)
    if (existing) return existing
    const state: SpikeBookState<TAssets> = {
      schemaVersion: 1,
      snapshot: { ...snapshot },
      assets: null,
      receipts: {},
      history: []
    }
    await this.writeState(snapshot.bookId, state)
    return state
  }

  async findReceipt(bookId: string, idempotencyKey: string): Promise<BookCommitReceipt | null> {
    const state = await this.readState(bookId)
    return state?.receipts[idempotencyKey] ?? null
  }

  async readSnapshot(bookId: string): Promise<BookCommitSnapshot> {
    const state = await this.requireState(bookId)
    return { ...state.snapshot }
  }

  async stageCandidate(request: BookCommitRequest<TAssets>): Promise<StagedBookCandidate> {
    assertSafeId(request.bookId, 'bookId')
    const ref = this.candidatePath(request.bookId, request.idempotencyKey)
    const candidate: SpikeCandidate<TAssets> = {
      schemaVersion: 1,
      status: 'prepared',
      request,
      updatedAt: this.now()
    }
    await this.files.write(ref, JSON.stringify(candidate, null, 2))
    return { ref }
  }

  async publishCandidate(input: PublishBookCandidateInput<TAssets>): Promise<BookCommitReceipt> {
    const candidate = await this.readCandidate(input.candidate)
    if (candidate.status !== 'prepared') throw new Error(`candidate is ${candidate.status}`)
    if (candidate.request.idempotencyKey !== input.request.idempotencyKey) {
      throw new Error('candidate idempotency key mismatch')
    }

    const state = await this.requireState(input.request.bookId)
    const conflicts = compareSnapshots(input.expected, state.snapshot)
    if (conflicts.length > 0) throw new BookCommitConflictError(conflicts)

    const committedAt = this.now()
    const receipt: BookCommitReceipt = {
      idempotencyKey: input.request.idempotencyKey,
      bookId: input.request.bookId,
      version: input.nextVersion,
      committedAt
    }
    const next: SpikeBookState<TAssets> = {
      schemaVersion: 1,
      snapshot: { ...state.snapshot, version: input.nextVersion },
      assets: input.request.assets,
      receipts: { ...state.receipts, [input.request.idempotencyKey]: receipt },
      history: [
        ...state.history,
        {
          idempotencyKey: input.request.idempotencyKey,
          taskId: input.request.taskId,
          taskVersion: input.request.taskVersion,
          version: input.nextVersion,
          committedAt
        }
      ]
    }

    // This single atomic replacement is the visible commit point.
    await this.writeState(input.request.bookId, next)
    await this.writeCandidate(input.candidate, { ...candidate, status: 'committed', updatedAt: committedAt })
    return receipt
  }

  async discardCandidate(candidate: StagedBookCandidate): Promise<void> {
    const current = await this.readCandidate(candidate)
    await this.writeCandidate(candidate, { ...current, status: 'discarded', updatedAt: this.now() })
  }

  async readBookState(bookId: string): Promise<SpikeBookState<TAssets> | null> {
    return this.readState(bookId)
  }

  private async requireState(bookId: string): Promise<SpikeBookState<TAssets>> {
    const state = await this.readState(bookId)
    if (!state) throw new Error(`spike book is not initialized: ${bookId}`)
    return state
  }

  private async readState(bookId: string): Promise<SpikeBookState<TAssets> | null> {
    assertSafeId(bookId, 'bookId')
    const raw = await this.files.read(this.statePath(bookId))
    if (raw === null) return null
    const value = JSON.parse(raw) as SpikeBookState<TAssets>
    if (value?.schemaVersion !== 1 || value.snapshot?.bookId !== bookId) {
      throw new Error(`invalid spike book state: ${bookId}`)
    }
    return value
  }

  private async writeState(bookId: string, state: SpikeBookState<TAssets>): Promise<void> {
    await this.files.write(this.statePath(bookId), JSON.stringify(state, null, 2))
  }

  private async readCandidate(candidate: StagedBookCandidate): Promise<SpikeCandidate<TAssets>> {
    const raw = await this.files.read(candidate.ref)
    if (raw === null) throw new Error(`missing candidate: ${candidate.ref}`)
    const value = JSON.parse(raw) as SpikeCandidate<TAssets>
    if (value?.schemaVersion !== 1 || !value.request?.idempotencyKey) {
      throw new Error(`invalid candidate: ${candidate.ref}`)
    }
    return value
  }

  private async writeCandidate(candidate: StagedBookCandidate, value: SpikeCandidate<TAssets>): Promise<void> {
    await this.files.write(candidate.ref, JSON.stringify(value, null, 2))
  }

  private statePath(bookId: string): string {
    return `${this.root}/${bookId}/state.json`
  }

  private candidatePath(bookId: string, idempotencyKey: string): string {
    const encoded = toBase64Url(idempotencyKey)
    if (encoded.length > 180) throw new Error('idempotency key is too long')
    return `${this.root}/${bookId}/candidates/${encoded}.json`
  }
}

function compareSnapshots(expected: BookCommitSnapshot, current: BookCommitSnapshot): BookCommitConflictCode[] {
  const conflicts: BookCommitConflictCode[] = []
  if (expected.activeRunId !== current.activeRunId) conflicts.push('run-changed')
  if (expected.version !== current.version) conflicts.push('version-changed')
  if (expected.lockVersion !== current.lockVersion) conflicts.push('locks-changed')
  if (expected.instructionVersion !== current.instructionVersion) conflicts.push('instructions-changed')
  return conflicts
}

function assertSafeId(value: string, label: string): void {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error(`${label} contains unsafe characters`)
}

function toBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
