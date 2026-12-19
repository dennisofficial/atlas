import type { EventDraft, ThreadId } from '@dltech/atlas-core'
import type { AgentIntake, PendingDrain } from '@dltech/atlas-agent'
import type { AgentRuntime, RuntimeLease } from './runtime'
import { RuntimeCapabilityError } from './runtime'

type Entry = { drafts: EventDraft[]; wakesTurn: boolean }

export type PostOptions = { idempotencyKey?: string | undefined }

const stampedDraft = (row: { id: number; draft: EventDraft }): EventDraft =>
  row.draft.type === 'user-said' ? { ...row.draft, inboxId: row.id } : row.draft

export class SdkIntake implements AgentIntake {
  private queue: Entry[] = []
  private readonly listeners = new Set<() => void>()
  private readonly localIds = new Set<number>()
  private lease: RuntimeLease | undefined
  private writes = Promise.resolve()

  constructor(private readonly args: { runtime?: AgentRuntime | undefined; threadId: ThreadId }) {}

  bind(lease: RuntimeLease | undefined): void {
    this.lease = lease
    this.localIds.clear()
  }

  post(draft: EventDraft, options: PostOptions = {}): Promise<number> {
    const { runtime, threadId } = this.args
    if (!runtime) return Promise.reject(new Error('enqueue requires a durable runtime'))
    const { idempotencyKey } = options
    if (idempotencyKey !== undefined && runtime.features?.idempotencyKey !== true) {
      return Promise.reject(new RuntimeCapabilityError('idempotency keys'))
    }
    const args =
      idempotencyKey === undefined ? { threadId, draft } : { threadId, draft, idempotencyKey }
    const write = this.writes.then(() => runtime.enqueue(args))
    this.writes = write.then(
      () => undefined,
      () => undefined,
    )
    return write
  }

  async enqueue(args: { drafts: readonly EventDraft[]; wakesTurn?: boolean }): Promise<void> {
    if (this.args.runtime) {
      const posted = args.drafts.map((draft) => this.post(draft))
      for (const id of await Promise.all(posted)) this.localIds.add(id)
    } else {
      this.queue.push({ drafts: [...args.drafts], wakesTurn: args.wakesTurn ?? true })
    }
    for (const listener of this.listeners) listener()
  }

  get queued(): number {
    return this.queue.reduce((size, entry) => size + entry.drafts.length, 0)
  }

  async hasPrompt(): Promise<boolean> {
    await this.writes
    if (this.lease)
      return (await this.lease.pending()).some(({ draft }) => draft.type === 'user-said')
    return this.queue.some(({ drafts }) => drafts.some((draft) => draft.type === 'user-said'))
  }

  async hasPending(): Promise<boolean> {
    await this.writes
    return this.lease ? (await this.lease.pending()).length > 0 : this.queue.length > 0
  }

  async clear(): Promise<void> {
    this.queue = []
    await this.writes
    if (!this.lease || !this.localIds.size) return
    const pending = await this.lease.pending()
    const ids = pending.map((row) => row.id).filter((id) => this.localIds.has(id))
    if (ids.length) await this.lease.discard(ids)
  }

  prepare: AgentIntake['prepare'] = async (): Promise<PendingDrain> => {
    if (this.lease) {
      await this.writes
      const rows = await this.lease.pending()
      const drafts = rows.map((row) => stampedDraft(row))
      const ids = rows.map((row) => row.id)
      return {
        consumedInboxIds: ids,
        drafts,
        wakesTurn: drafts.length > 0,
        acknowledge: () => {
          for (const id of ids) this.localIds.delete(id)
        },
      }
    }
    const taken = this.queue
    this.queue = []
    return {
      drafts: taken.flatMap((entry) => entry.drafts),
      wakesTurn: taken.some((entry) => entry.wakesTurn),
      release: () => {
        this.queue = [...taken, ...this.queue]
      },
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
}
