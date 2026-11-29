import type { RecordEvent } from '@dltech/atlas-core'
import type { z } from 'zod'

import type { SessionLog } from './session-log'
import { olderVisibleOf } from './session-log-restore'
import { olderOverHttp, type OlderFetch } from './session-older'
import { OLDER_PAGE, type SessionWindow } from './session-window'

export type OlderWindowArgs = {
  log: SessionLog
  sessionId: string
  window: SessionWindow
  count: number
  fetchOlder?: OlderFetch | undefined
  eventSchema?: z.ZodType<RecordEvent> | undefined
}

type OlderScanState = { oldest: number; floor: number }

const olderWindowOf = async (
  args: OlderWindowArgs & { beforeSeq: number },
): Promise<{ events: readonly RecordEvent[]; floor: number }> => {
  const oldest = args.window.events[0]?.seq
  if (args.beforeSeq === oldest) {
    const cached = await olderVisibleOf({
      log: args.log,
      sessionId: args.sessionId,
      window: args.window,
      count: args.count,
    })
    if (cached.length > 0) return { events: cached, floor: args.beforeSeq }
  }
  const fetchOlder = args.fetchOlder
  if (fetchOlder === undefined) return { events: [], floor: args.beforeSeq }
  return olderOverHttp({
    fetchOlder: (input) => fetchOlder({ ...input, sessionId: args.sessionId }),
    beforeSeq: args.beforeSeq,
    count: args.count,
    visibility: args.window.visibility,
    eventSchema: args.eventSchema,
  })
}

export type OlderLoaderArgs = {
  log: SessionLog
  sessionId: string
  windowOf: () => SessionWindow
  extend: (visible: readonly RecordEvent[]) => void
  fetchOlder?: OlderFetch | undefined
  eventSchema?: z.ZodType<RecordEvent> | undefined
}

export const createOlderLoader = (args: OlderLoaderArgs): (() => Promise<number>) => {
  let inFlight: Promise<number> | undefined
  let scan: OlderScanState | undefined
  const run = async (): Promise<number> => {
    const window = args.windowOf()
    const oldest = window.events[0]?.seq
    if (oldest === undefined) return 0
    const beforeSeq = scan?.oldest === oldest ? scan.floor : oldest
    if (beforeSeq <= 1) return 0
    const older = await olderWindowOf({
      log: args.log,
      sessionId: args.sessionId,
      window,
      count: OLDER_PAGE,
      fetchOlder: args.fetchOlder,
      eventSchema: args.eventSchema,
      beforeSeq,
    })
    if (older.events.length === 0) {
      scan = { oldest, floor: older.floor }
      return 0
    }
    scan = undefined
    args.extend(older.events)
    return older.events.length
  }
  const load = (): Promise<number> => {
    if (inFlight !== undefined) return inFlight
    const current = run().catch(() => 0)
    inFlight = current
    void current.finally(() => {
      if (inFlight === current) inFlight = undefined
    })
    return current
  }
  return load
}
