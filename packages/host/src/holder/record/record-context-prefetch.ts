import type { RecordEvent } from '@dltech/atlas-core'

import type { RecordLoadMeter } from './record-load-meter'

export type ContextRead = (args: {
  floor: number
  meter: RecordLoadMeter
  resolveBlobs: boolean
}) => Promise<RecordEvent[]>

type ContextReadArgs = {
  floor: number
  read: ContextRead
  fork: () => RecordLoadMeter
}

export class ContextPrefetch {
  private readonly meter: RecordLoadMeter
  private readonly events: Promise<RecordEvent[] | undefined>

  constructor(private readonly args: ContextReadArgs) {
    this.meter = args.fork()
    this.events = args
      .read({ floor: args.floor, meter: this.meter, resolveBlobs: false })
      .catch(() => undefined)
  }

  async eventsFrom(
    floor: number,
  ): Promise<{ events: RecordEvent[]; meter: RecordLoadMeter } | undefined> {
    if (floor < this.args.floor) return undefined
    const events = await this.events
    if (events === undefined) return undefined
    return { events: events.filter((event) => event.seq >= floor), meter: this.meter }
  }
}

export const contextFrom = async (
  args: ContextReadArgs & {
    prefetch: ContextPrefetch | undefined
    resolveBlobsOf: (events: readonly RecordEvent[], meter: RecordLoadMeter) => Promise<void>
    onRead: (meter: RecordLoadMeter) => void
  },
): Promise<RecordEvent[]> => {
  const prefetched = await args.prefetch?.eventsFrom(args.floor)
  if (prefetched !== undefined) {
    await args.resolveBlobsOf(prefetched.events, prefetched.meter)
    args.onRead(prefetched.meter)
    return prefetched.events
  }
  const meter = args.fork()
  const events = await args.read({ floor: args.floor, meter, resolveBlobs: true })
  args.onRead(meter)
  return events
}
