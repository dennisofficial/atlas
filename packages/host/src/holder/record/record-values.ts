import { blobRefsOf, resolveBody, type RecordEvent, type ThreadId } from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'

import { RecordBlobs, fetchMissingBlobs } from './record-blobs'
import type { RecordLoadMeter } from './record-load-meter'
import { readEventAtSeq } from './record-pages'
import { FactValues } from './record-refs'

export class RecordValues {
  private readonly blobs = new RecordBlobs()
  private factValues = new FactValues()
  private fetched = 0

  constructor(
    private readonly args: {
      plane: ControlPlane
      threadId: ThreadId
      meter: () => RecordLoadMeter
    },
  ) {}

  adopt(window: readonly RecordEvent[]): void {
    this.factValues = new FactValues()
    this.blobs.prune(window)
  }

  async resolveBlobsOf(events: readonly RecordEvent[], meter?: RecordLoadMeter): Promise<void> {
    this.fetched += await fetchMissingBlobs({
      plane: this.args.plane,
      blobs: this.blobs,
      meter: meter ?? this.args.meter(),
      events,
    })
  }

  retainLocal(resolved: ReadonlyMap<string, unknown>): void {
    for (const [hash, value] of resolved) this.blobs.retainLocal({ hash, value })
  }

  resolvedEvent(event: RecordEvent): RecordEvent {
    if (blobRefsOf(event).length === 0) return event
    return resolveBody({ body: event, values: this.blobs.valuesOf() })
  }

  readEventAt(seq: number): Promise<RecordEvent | undefined> {
    return readEventAtSeq({
      plane: this.args.plane,
      threadId: this.args.threadId,
      seq,
      onEvent: (event) => this.resolveBlobsOf([event]),
    })
  }

  factValue(args: { value: unknown }): Promise<unknown> {
    return this.factValues.valueOf({
      value: args.value,
      load: async (seq) => {
        const event = await this.readEventAt(seq)
        return event === undefined ? undefined : this.resolvedEvent(event)
      },
    })
  }

  retainedBytes(): number {
    return this.blobs.retainedBytes()
  }

  fetchedBlobs(): { blobs: number; bytes: number } {
    return { blobs: this.blobs.size(), bytes: this.fetched }
  }
}
