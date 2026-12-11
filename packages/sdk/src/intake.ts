import type { EventDraft, ThreadId } from '@dltech/atlas-core'

import type { AgentIntake, PendingDrain } from '@dltech/atlas-agent'

type Entry = { drafts: EventDraft[]; wakesTurn: boolean }

export class SdkIntake implements AgentIntake {
  private queue: Entry[] = []
  private readonly listeners = new Set<() => void>()

  enqueue(args: { drafts: readonly EventDraft[]; wakesTurn?: boolean }): void {
    this.queue.push({ drafts: [...args.drafts], wakesTurn: args.wakesTurn ?? true })
    for (const listener of this.listeners) listener()
  }

  get pending(): number {
    return this.queue.reduce((total, entry) => total + entry.drafts.length, 0)
  }

  clear(): void {
    this.queue = []
  }

  prepare: AgentIntake['prepare'] = async (_args: {
    threadId: ThreadId
  }): Promise<PendingDrain> => {
    const taken = this.queue
    this.queue = []
    const drafts = taken.flatMap((entry) => entry.drafts)
    return {
      drafts,
      wakesTurn: taken.some((entry) => entry.wakesTurn),
      acknowledge: () => undefined,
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
