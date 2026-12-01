import type { ControlPlane, ReadEventsPage, ReadEventsTimings } from '@dltech/atlas-control'
import type { RecordEvent, RecordEventType, ThreadId } from '@dltech/atlas-core'
import type { RecordLoadMeter } from './record-load-meter'

const READ_PAGE = 1000

const yieldToLoop = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

const decodedPage = (args: {
  page: ReadEventsPage
  meter: RecordLoadMeter | undefined
}): RecordEvent[] => {
  const { page, meter } = args
  const decodeLater = page.decodeLater
  if (decodeLater === undefined) return page.events
  return meter === undefined ? decodeLater() : meter.decode(decodeLater)
}

export const readPagesOf = async (args: {
  plane: ControlPlane
  threadId: ThreadId
  afterSeq: number
  visible: boolean
  hiddenTypes?: readonly RecordEventType[] | undefined
  onlyTypes?: readonly RecordEventType[] | undefined
  excludeTypes?: readonly RecordEventType[] | undefined
  meter?: RecordLoadMeter | undefined
  pageSize?: number | undefined
  maxPageBytes?: number | undefined
  throughSeq?: number | undefined
  yieldBetween?: boolean | undefined
  onPage(events: readonly RecordEvent[]): Promise<void>
}): Promise<RecordEvent[]> => {
  const events: RecordEvent[] = []
  const fetchAfter = (afterSeq: number): Promise<ReadEventsPage> => {
    const readFrom = (timings?: ReadEventsTimings) =>
      args.plane.readEvents({
        threadId: args.threadId,
        afterSeq,
        limit: args.pageSize ?? READ_PAGE,
        ...(args.maxPageBytes === undefined ? {} : { maxBytes: args.maxPageBytes }),
        visible: args.visible,
        ...(args.hiddenTypes === undefined ? {} : { hiddenTypes: args.hiddenTypes }),
        ...(args.onlyTypes === undefined ? {} : { onlyTypes: args.onlyTypes }),
        ...(args.excludeTypes === undefined ? {} : { excludeTypes: args.excludeTypes }),
        deferDecode: true,
        timings,
      })
    return args.meter === undefined ? readFrom() : args.meter.read(readFrom)
  }
  let pending = fetchAfter(args.afterSeq)
  for (;;) {
    const page = await pending
    const { next } = page
    pending = next === undefined ? pending : fetchAfter(next)
    const decoded = decodedPage({ page, meter: args.meter })
    const { throughSeq } = args
    const kept =
      throughSeq === undefined ? decoded : decoded.filter((event) => event.seq <= throughSeq)
    events.push(...kept)
    try {
      await args.onPage(kept)
    } catch (error) {
      pending.catch(() => undefined)
      throw error
    }
    if (next === undefined || kept.length < decoded.length) {
      if (next !== undefined) pending.catch(() => undefined)
      return events
    }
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
