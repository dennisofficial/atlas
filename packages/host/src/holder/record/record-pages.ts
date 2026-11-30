import type { ControlPlane, ReadEventsTimings } from '@dltech/atlas-control'
import type { RecordEvent, RecordEventType, ThreadId } from '@dltech/atlas-core'
import type { RecordLoadMeter } from './record-load-meter'

const READ_PAGE = 1000

const yieldToLoop = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

export const readPagesOf = async (args: {
  plane: ControlPlane
  threadId: ThreadId
  afterSeq: number
  visible: boolean
  hiddenTypes?: readonly RecordEventType[] | undefined
  meter?: RecordLoadMeter | undefined
  pageSize?: number | undefined
  maxPageBytes?: number | undefined
  throughSeq?: number | undefined
  yieldBetween?: boolean | undefined
  onPage(events: readonly RecordEvent[]): Promise<void>
}): Promise<RecordEvent[]> => {
  const events: RecordEvent[] = []
  let afterSeq = args.afterSeq
  for (;;) {
    const readFrom = (timings?: ReadEventsTimings) =>
      args.plane.readEvents({
        threadId: args.threadId,
        afterSeq,
        limit: args.pageSize ?? READ_PAGE,
        ...(args.maxPageBytes === undefined ? {} : { maxBytes: args.maxPageBytes }),
        visible: args.visible,
        ...(args.hiddenTypes === undefined ? {} : { hiddenTypes: args.hiddenTypes }),
        timings,
      })
    const page = args.meter === undefined ? await readFrom() : await args.meter.read(readFrom)
    const { throughSeq } = args
    const kept =
      throughSeq === undefined
        ? page.events
        : page.events.filter((event) => event.seq <= throughSeq)
    events.push(...kept)
    await args.onPage(kept)
    if (page.next === undefined || kept.length < page.events.length) return events
    afterSeq = page.next
    if (args.yieldBetween === true) await yieldToLoop()
  }
}

export const readEventAtSeq = async (args: {
  plane: ControlPlane
  threadId: ThreadId
  seq: number
  onEvent(event: RecordEvent): Promise<void>
}): Promise<RecordEvent | undefined> => {
  const page = await args.plane.readEvents({
    threadId: args.threadId,
    afterSeq: args.seq - 1,
    limit: 1,
    visible: false,
  })
  const event = page.events[0]
  if (event?.seq !== args.seq) return undefined
  await args.onEvent(event)
  return event
}
