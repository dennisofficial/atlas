import { HOLDER_STATE_TYPES, type RecordEvent, type ThreadId } from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'

import { CLAIM_PAGE_BYTES, CLAIM_PAGE_EVENTS } from './record-claim'
import { readPagesOf } from './record-pages'
import type { RecordWindow } from './record-window'

export class RecordHydration {
  private hydrated: RecordEvent[] | undefined = undefined
  private hydrating: { generation: number; run: Promise<readonly RecordEvent[]> } | undefined
  private generation = 0

  constructor(
    private readonly args: {
      plane: ControlPlane
      threadId: ThreadId
      window: RecordWindow
      resolveBlobsOf: (events: readonly RecordEvent[]) => Promise<void>
    },
  ) {}

  reset(): void {
    this.hydrated = undefined
    this.hydrating = undefined
    this.generation += 1
  }

  push(event: RecordEvent): void {
    this.hydrated?.push(event)
  }

  loaded(): readonly RecordEvent[] | undefined {
    const window = this.args.window
    if (!window.isLoaded()) return undefined
    return window.floorSeq() <= 1 ? window.all() : this.hydrated
  }

  async full(): Promise<readonly RecordEvent[]> {
    const window = this.args.window
    await window.ready()
    if (window.floorSeq() <= 1) return window.all()
    if (this.hydrated !== undefined) return this.hydrated
    if (this.hydrating?.generation !== this.generation) {
      this.hydrating = { generation: this.generation, run: this.hydrate() }
    }
    return await this.hydrating.run
  }

  private async hydrate(): Promise<readonly RecordEvent[]> {
    const generation = this.generation
    const window = this.args.window
    const below = await readPagesOf({
      plane: this.args.plane,
      threadId: this.args.threadId,
      afterSeq: 0,
      visible: true,
      hiddenTypes: HOLDER_STATE_TYPES,
      pageSize: CLAIM_PAGE_EVENTS,
      maxPageBytes: CLAIM_PAGE_BYTES,
      throughSeq: window.floorSeq() - 1,
      yieldBetween: true,
      onPage: (events) => this.args.resolveBlobsOf(events),
    })
    if (generation !== this.generation) return this.full()
    this.hydrated = [...below, ...window.loadedEvents()]
    return this.hydrated
  }
}
