import { describe, expect, it } from 'bun:test'
import {
  ECompactionAnchor,
  EMPTY_VISIBILITY,
  recordEventSchema,
  stepVisibility,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { readEventRange } from '../session-older'
import { clientViewKeyOf } from '../session-view-key'
import { memorySessionLog, SESSION_LOG_STRUCTURE_VERSION } from '../session-log'
import { restoredWindowOf } from '../session-log-restore'
import {
  applyPageOutcome,
  EMPTY_WINDOW,
  withOlderEvents,
  type SessionWindow,
} from '../session-window'
import type { OlderEventsPage } from '../stream-ports'
import { headOf, mintEvents } from './support'

const SESSION = 's1'

const summary = (args: {
  fromSeq: number
  throughSeq: number
  auto?: boolean
}): RecordEventBody => ({
  type: 'history-summarised',
  ...args,
  anchor: ECompactionAnchor.Prefix,
  summary: 'earlier work',
})

const LOG = mintEvents({
  bodies: [
    { type: 'user-said', text: 'a' },
    { type: 'assistant-said', parts: [{ type: 'text', text: 'x' }], stopped: true },
    { type: 'user-said', text: 'b' },
    { type: 'assistant-said', parts: [{ type: 'text', text: 'y' }], stopped: true },
    { type: 'user-said', text: 'c' },
    summary({ fromSeq: 1, throughSeq: 4 }),
    { type: 'user-said', text: 'd' },
  ],
})

const pageOf = (events: readonly RecordEvent[], head = headOf(LOG)) => ({
  events: events.map((event) => ({ ...event })) as unknown[],
  head,
})

const pagedWindow = (events: readonly RecordEvent[], size: number): SessionWindow => {
  let window = EMPTY_WINDOW
  for (let index = 0; index < events.length; index += size) {
    window = applyPageOutcome({
      window,
      page: pageOf(events.slice(index, index + size)),
    }).window
  }
  return window
}

const seqsOf = (events: readonly RecordEvent[]): number[] => events.map((event) => event.seq)

const typesOf = (events: readonly RecordEvent[]): string[] => events.map((event) => event.type)

const saveWindow = async (log: ReturnType<typeof memorySessionLog>, window: SessionWindow) => {
  await log.appendPage({ sessionId: SESSION, events: LOG, head: headOf(LOG) })
  await log.saveSnapshot({
    sessionId: SESSION,
    snapshot: {
      version: SESSION_LOG_STRUCTURE_VERSION,
      viewKey: clientViewKeyOf([]),
      cursor: window.cursor,
      visibility: window.visibility,
      pending: window.pending,
      view: window.view,
      failureMessage: window.failureMessage,
      durable: window.durable,
      commandLog: window.commandLog,
      quickStops: window.quickStops,
      throughSeq: window.cursor?.seq ?? 0,
      completeFrom: 1,
    },
  })
}

const serverOf = (events: readonly RecordEvent[]) => {
  const calls: number[] = []
  const fetchOlder = async (input: {
    afterSeq: number
    limit: number
  }): Promise<OlderEventsPage> => {
    calls.push(input.afterSeq)
    const page = events.filter((event) => event.seq > input.afterSeq).slice(0, input.limit)
    const last = page[page.length - 1]
    return page.length === input.limit && last !== undefined
      ? { events: page.map((event) => ({ ...event })), next: last.seq }
      : { events: page.map((event) => ({ ...event })) }
  }
  return { calls, fetchOlder }
}

describe('a summarized transcript', () => {
  it('keeps the covered messages and the marker between them and the recent part', () => {
    const window = pagedWindow(LOG, LOG.length)

    expect(typesOf(window.events)).toEqual([
      'user-said',
      'assistant-said',
      'user-said',
      'assistant-said',
      'user-said',
      'history-summarised',
      'user-said',
    ])
    expect(seqsOf(window.agentEvents)).toEqual([5, 6, 7])
  })

  it('reads the same rows one page at a time as all at once', () => {
    const whole = pagedWindow(LOG, LOG.length)
    for (const size of [1, 2, 3, 6]) {
      const window = pagedWindow(LOG, size)
      expect(seqsOf(window.events)).toEqual(seqsOf(whole.events))
      expect(seqsOf(window.agentEvents)).toEqual(seqsOf(whole.agentEvents))
      expect(seqsOf(window.foldable)).toEqual(seqsOf(whole.foldable))
    }
  })

  it('reads the same rows back from the cache', async () => {
    const whole = pagedWindow(LOG, LOG.length)
    const log = memorySessionLog()
    await saveWindow(log, whole)

    const restored = await restoredWindowOf({ log, sessionId: SESSION })

    expect(restored?.events).toEqual(whole.events)
    expect(seqsOf(restored?.agentEvents ?? [])).toEqual(seqsOf(whole.agentEvents))
  })

  it('reads the same rows from an older page', async () => {
    const tailWindow = applyPageOutcome({
      window: EMPTY_WINDOW,
      page: pageOf(LOG.slice(5)),
    }).window
    expect(seqsOf(tailWindow.events)).toEqual([6, 7])

    const range = await readEventRange({
      fetchOlder: serverOf(LOG).fetchOlder,
      afterSeq: 0,
      beforeSeq: 6,
      limit: 100,
      budget: 4,
      eventSchema: recordEventSchema,
      visibility: tailWindow.visibility,
    })
    const merged = withOlderEvents({ window: tailWindow, events: range.events })

    expect(seqsOf(merged.events)).toEqual(seqsOf(pagedWindow(LOG, LOG.length).events))
  })

  it('removes nothing when a summary lands while the session is live', () => {
    const before = applyPageOutcome({ window: EMPTY_WINDOW, page: pageOf(LOG.slice(0, 5)) })
    const after = applyPageOutcome({ window: before.window, page: pageOf(LOG.slice(5)) })

    expect(seqsOf(after.window.events)).toEqual(seqsOf(before.window.events).concat([6, 7]))
    expect(seqsOf(before.window.agentEvents)).toEqual([1, 2, 3, 4, 5])
    expect(seqsOf(after.window.agentEvents)).toEqual([5, 6, 7])
  })

  it('gives the agent its messages back when a live rewind removes the summary', () => {
    const events = mintEvents({
      bodies: [
        { type: 'user-said', text: 'a' },
        { type: 'user-said', text: 'b' },
        { type: 'user-said', text: 'c' },
        summary({ fromSeq: 1, throughSeq: 2 }),
        { type: 'user-said', text: 'd' },
        { type: 'history-rewound', toSeq: 3 },
      ],
    })
    const before = applyPageOutcome({ window: EMPTY_WINDOW, page: pageOf(events.slice(0, 5)) })
    const after = applyPageOutcome({ window: before.window, page: pageOf(events.slice(5)) })

    expect(seqsOf(before.window.agentEvents)).toEqual([3, 4, 5])
    expect(seqsOf(after.window.agentEvents)).toEqual([1, 2, 3])
    expect(seqsOf(after.window.events)).toEqual([1, 2, 3])
  })

  it('hides a message a rewind removed even when a summary covered it', () => {
    const events = mintEvents({
      bodies: [
        { type: 'user-said', text: 'a' },
        { type: 'user-said', text: 'b' },
        summary({ fromSeq: 1, throughSeq: 2 }),
        { type: 'user-said', text: 'c' },
        { type: 'history-rewound', toSeq: 1 },
      ],
    })
    const window = applyPageOutcome({ window: EMPTY_WINDOW, page: pageOf(events) }).window

    expect(seqsOf(window.events)).toEqual([1])
  })
})

describe('paging over a long summarized range', () => {
  const long = mintEvents({
    bodies: [
      ...Array.from(
        { length: 120 },
        (_, index): RecordEventBody => ({ type: 'user-said', text: `m${index}` }),
      ),
      summary({ fromSeq: 1, throughSeq: 100 }),
      { type: 'user-said', text: 'recent' },
    ],
  })
  const visibility = long.reduce(stepVisibility, EMPTY_VISIBILITY)

  it('reads every row the operator sees and completes in bounded requests', async () => {
    const server = serverOf(long)
    const range = await readEventRange({
      fetchOlder: server.fetchOlder,
      afterSeq: 0,
      beforeSeq: 123,
      limit: 40,
      budget: 10,
      eventSchema: recordEventSchema,
      visibility,
    })

    expect(range.complete).toBe(true)
    expect(seqsOf(range.events)).toEqual(Array.from({ length: 122 }, (_, index) => index + 1))
    expect(server.calls.length).toBeLessThan(10)
  })

  it('walks every page forward without repeating a request', async () => {
    const server = serverOf(long)
    let cursor = 0
    let requests = 0
    const pages: number[] = []
    while (requests < 8) {
      requests += 1
      const page = await server.fetchOlder({ afterSeq: cursor, limit: 40 })
      pages.push(page.events.length)
      const next = page.next
      if (next === undefined) break
      expect(next).toBeGreaterThan(cursor)
      cursor = next
    }
    expect(pages).toEqual([40, 40, 40, 2])
  })
})
