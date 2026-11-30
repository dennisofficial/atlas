import type { ControlPlane } from '@dltech/atlas-control'
import type { ThreadId } from '@dltech/atlas-core'

import { readThreadInbox } from '../held-inbox'

type ReadingPlane = {
  readEvents(args: never): Promise<{ events: readonly { seq?: number }[] }>
}

export const withThreadSummaries = (plane: object): ControlPlane => {
  const reading = plane as ReadingPlane
  const seen = new Set<string>()
  let summarising: Promise<unknown> = Promise.resolve()

  const summariesOf = async (threadIds: readonly string[]) => {
    const rows = []
    for (const threadId of threadIds) {
      seen.add(threadId)
      const page = await reading.readEvents({
        threadId,
        afterSeq: 0,
        limit: 1000,
        visible: false,
      } as never)
      const last = page.events.at(-1)
      rows.push({
        threadId,
        headSeq: last === undefined ? 0 : (last.seq ?? page.events.length),
        headHash: '',
      })
    }
    return rows
  }

  const queuedOf = async (sessionId: string): Promise<string[]> => {
    const queued: string[] = []
    for (const threadId of seen) {
      const entries = await readThreadInbox({
        plane: plane as ControlPlane,
        sessionId,
        threadId: threadId as ThreadId,
      }).catch(() => [])
      if (entries.length > 0) queued.push(threadId)
    }
    return queued
  }

  return {
    ...plane,
    readThreadSummaries: (args: { threadIds: readonly string[] }) => {
      summarising = summariesOf(args.threadIds)
      return summarising
    },
    queuedThreadIds: async (args: { sessionId: string }) => {
      await summarising.catch(() => undefined)
      return await queuedOf(args.sessionId)
    },
  } as unknown as ControlPlane
}
