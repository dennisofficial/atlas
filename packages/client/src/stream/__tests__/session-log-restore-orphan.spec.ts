import { describe, expect, it } from 'bun:test'
import { EMPTY_PENDING, EMPTY_VISIBILITY, initialFailureMessage } from '@dltech/atlas-core'
import { initialSessionViewState } from '@dltech/atlas-core'
import { EStreamCacheOutcome } from '@dltech/atlas-protocol'

import { memorySessionLog, SESSION_LOG_STRUCTURE_VERSION } from '../session-log'
import { restoredWindowResultOf } from '../session-log-restore'
import { createSessionLogWriter } from '../session-log-writer'
import { clientViewKeyOf } from '../session-view-key'
import { applyPage, EMPTY_WINDOW } from '../session-window'
import { headOf, mintUserEvents } from './support'

const SESSION = 'session-1'

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('restoring a snapshot whose events are gone', () => {
  it('cold-loads when an open session re-saves its snapshot after the log was deleted', async () => {
    const log = memorySessionLog()
    const writer = createSessionLogWriter({ log, sessionId: SESSION })
    const events = mintUserEvents({ count: 3 })
    const window = applyPage({ window: EMPTY_WINDOW, page: { events, head: headOf(events) } })
    writer.append({ events, head: headOf(events) })
    writer.save({ window, completeFrom: 1 })
    await settle()

    await log.deleteSession(SESSION)
    writer.save({ window, completeFrom: 1 })
    await settle()

    const restored = await restoredWindowResultOf({ log, sessionId: SESSION })
    expect(restored.outcome).toBe(EStreamCacheOutcome.Unusable)
  })

  it('restores a snapshot that never claimed any events', async () => {
    const log = memorySessionLog()
    await log.saveSnapshot({
      sessionId: SESSION,
      snapshot: {
        version: SESSION_LOG_STRUCTURE_VERSION,
        viewKey: clientViewKeyOf([]),
        cursor: { seq: 40, hash: 'h' },
        visibility: EMPTY_VISIBILITY,
        pending: EMPTY_PENDING,
        view: initialSessionViewState,
        failureMessage: initialFailureMessage,
        durable: [],
        commandLog: [],
        throughSeq: 40,
        completeFrom: 41,
      },
    })

    const restored = await restoredWindowResultOf({ log, sessionId: SESSION })
    expect(restored.outcome).toBe(EStreamCacheOutcome.Restored)
  })
})
