import { expect, it } from 'bun:test'
import {
  EMPTY_PENDING,
  EMPTY_VISIBILITY,
  initialFailureMessage,
  initialSessionViewState,
} from '@dltech/atlas-core'

import { SESSION_LOG_STRUCTURE_VERSION, type SessionLog } from '../session-log'
import { gcSessionLog } from '../session-log-gc'
import { clientViewKeyOf } from '../session-view-key'
import { threadSessionLog } from '../thread-session-log'
import { headOf, mintUserEvents } from './support'

const hour = 60 * 60 * 1000
const archived = [{ sessionId: 'one', archived: true }]

const seed = async (log: SessionLog) => {
  const events = mintUserEvents({ count: 3 })
  const cursor = headOf(events)
  await log.appendPage({ sessionId: 'one', events, head: cursor })
  await log.saveSnapshot({
    sessionId: 'one',
    snapshot: {
      version: SESSION_LOG_STRUCTURE_VERSION,
      viewKey: clientViewKeyOf([]),
      cursor,
      visibility: EMPTY_VISIBILITY,
      pending: EMPTY_PENDING,
      view: initialSessionViewState,
      failureMessage: initialFailureMessage,
      durable: [],
      commandLog: [],
      throughSeq: cursor.seq,
      completeFrom: 1,
    },
  })
  await gcSessionLog({ log, sessions: archived, now: 0 })
  return events
}

export const archiveGcContract = (connect: () => () => Promise<SessionLog>) => {
  it('restores a recent archive after restart, then expires it even outside the list', async () => {
    const open = connect()
    const log = await open()
    const events = await seed(log)
    await log.appendPage({ sessionId: 'omitted', events })
    const reopened = await open()
    await gcSessionLog({ log: reopened, sessions: archived, now: 19 * hour })
    expect((await reopened.loadSnapshot('one'))?.cursor).toEqual(headOf(events))
    expect(await reopened.readTail({ sessionId: 'one', count: 3 })).toEqual(events)
    await gcSessionLog({ log: reopened, sessions: [], now: 24 * hour })
    expect(await reopened.listSessions()).toEqual(['omitted'])
    expect(await reopened.readTail({ sessionId: 'one', count: 3 })).toEqual([])
    expect(await reopened.readTail({ sessionId: 'omitted', count: 3 })).toEqual(events)
  })

  it('expires the cached sub-agent threads of an archived session with it', async () => {
    const open = connect()
    const log = await open()
    const events = mintUserEvents({ count: 3 })
    const agent = threadSessionLog({ log, threadId: 'agent' })
    await agent.appendPage({ sessionId: 'one', events, head: headOf(events) })
    await gcSessionLog({ log, sessions: archived, now: 0 })
    expect(await agent.readTail({ sessionId: 'one', count: 3 })).toEqual(events)
    await gcSessionLog({ log, sessions: archived, now: 24 * hour })
    expect(await log.listSessions()).toEqual([])
    expect(await agent.readTail({ sessionId: 'one', count: 3 })).toEqual([])
  })

  it('cancels expiry on unarchive and gives the next archive a full day', async () => {
    const open = connect()
    const log = await open()
    await seed(log)
    await gcSessionLog({ log, sessions: [{ sessionId: 'one', archived: false }], now: hour })
    await gcSessionLog({ log, sessions: archived, now: 2 * hour })
    await gcSessionLog({ log, sessions: [], now: 24 * hour })
    expect(await log.listSessions()).toEqual(['one'])
    await gcSessionLog({ log, sessions: archived, now: 26 * hour })
    expect(await log.listSessions()).toEqual([])
  })

  for (const reset of ['clear', 'deleteSession'] as const) {
    it(`forgets expiry but keeps the store identity on ${reset}`, async () => {
      const open = connect()
      const log = await open()
      const storeId = await log.storeId?.()
      expect(storeId).toBeDefined()
      const events = await seed(log)
      if (reset === 'clear') await log.clear()
      else await log.deleteSession('one')
      const reopened = await open()
      await reopened.appendPage({ sessionId: 'one', events })
      await gcSessionLog({ log: reopened, sessions: [], now: 24 * hour })
      expect(await reopened.listSessions()).toEqual(['one'])
      expect(await reopened.storeId?.()).toBe(storeId)
    })
  }
}
