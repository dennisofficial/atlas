import { describe, expect, it } from 'bun:test'
import { ETurnCause, type RecordEvent, type RecordEventBody } from '@dltech/atlas-core'

import { memorySessionLog, SESSION_LOG_STRUCTURE_VERSION } from '../session-log'
import { restoredWindowOf } from '../session-log-restore'
import { clientViewKeyOf } from '../session-view-key'
import { applyPage, applyPageOutcome, EMPTY_WINDOW } from '../session-window'
import { headOf, mintEvents, mintUserEvents } from './support'

const SESSION = 'session-1'
const TOTAL = 20_000

const bodies: RecordEventBody[] = Array.from({ length: TOTAL }, (_, index) =>
  index % 25 === 0
    ? { type: 'turn-started', turnId: `turn-${index}`, cause: ETurnCause.Input }
    : index % 25 === 12
      ? {
          type: 'assistant-said',
          parts: [{ type: 'text', text: `a${index}` }],
        }
      : { type: 'user-said', text: `m${index}` },
)

const elapsedOf = async (run: () => Promise<unknown> | unknown): Promise<number> => {
  const startedAt = performance.now()
  await run()
  return Math.round((performance.now() - startedAt) * 10) / 10
}

describe('a twenty thousand event window', () => {
  const all: RecordEvent[] = mintEvents({ bodies })
  const head = headOf(all)
  const log = memorySessionLog()
  const full = applyPage({ window: EMPTY_WINDOW, page: { events: all, head } })
  let restored: Awaited<ReturnType<typeof restoredWindowOf>>

  it('loads and restores the whole log', async () => {
    await log.appendPage({ sessionId: SESSION, events: all, head })
    await log.saveSnapshot({
      sessionId: SESSION,
      snapshot: {
        version: SESSION_LOG_STRUCTURE_VERSION,
        viewKey: clientViewKeyOf([]),
        cursor: full.cursor,
        visibility: full.visibility,
        pending: full.pending,
        view: full.view,
        failureMessage: full.failureMessage,
        durable: full.durable,
        commandLog: full.commandLog,
        throughSeq: TOTAL,
        completeFrom: 1,
      },
    })

    const restoreMs = await elapsedOf(async () => {
      restored = await restoredWindowOf({ log, sessionId: SESSION })
    })
    const liveEvents = mintUserEvents({ count: 1, from: { seq: TOTAL, hash: head.hash } })
    const livePage = { events: liveEvents, head: headOf(liveEvents) }
    const firstMs = await elapsedOf(() =>
      applyPageOutcome({ window: restored as NonNullable<typeof restored>, page: livePage }),
    )
    const grown = applyPageOutcome({
      window: restored as NonNullable<typeof restored>,
      page: livePage,
    }).window
    const nextEvents = mintUserEvents({
      count: 1,
      from: { seq: TOTAL + 1, hash: headOf(liveEvents).hash },
    })
    const nextPage = { events: nextEvents, head: headOf(nextEvents) }
    const secondMs = await elapsedOf(() => applyPageOutcome({ window: grown, page: nextPage }))

    console.log(
      `20k window: restore ${restoreMs}ms, first live page ${firstMs}ms, second live page ${secondMs}ms`,
    )
    expect(restored?.events).toHaveLength(TOTAL)
    expect(restoreMs).toBeLessThan(2_000)
    expect(firstMs).toBeLessThan(200)
    expect(secondMs).toBeLessThan(200)
  })
})
