import { describe, expect, it } from 'bun:test'
import { EStreamCacheOutcome } from '@dltech/atlas-protocol'

import { memorySessionLog } from '../session-log'
import { createStreamConnection } from '../stream-connection'
import { threadSessionLog } from '../thread-session-log'
import {
  createFakeScheduler,
  createFakeTransport,
  eventsMessage,
  headOf,
  mintUserEvents,
  settle,
} from './support'

const SESSION = 'session-1'
const THREAD = 'agent-1'

const connect = () => {
  const fakes = createFakeTransport()
  const connection = createStreamConnection({
    transport: fakes.transport,
    scheduler: createFakeScheduler().scheduler,
  })
  return { connection, ...fakes }
}

describe('the sub-agent thread log', () => {
  it('reopens a seen sub-agent from the device after a restart', async () => {
    const device = memorySessionLog()
    const events = mintUserEvents({ count: 3 })
    const first = connect()
    const opened = first.connection.follow({
      sessionId: SESSION,
      threadId: THREAD,
      log: threadSessionLog({ log: device, threadId: THREAD }),
    })
    await settle()
    first.follows[0]?.handlers.handleFrame(eventsMessage({ id: 's1', events, live: true }))
    opened.close()
    await settle()

    const second = connect()
    const reopened = second.connection.follow({
      sessionId: SESSION,
      threadId: THREAD,
      log: threadSessionLog({ log: device, threadId: THREAD }),
    })
    await reopened.hydrated
    await settle()

    expect(second.follows[0]?.input).toMatchObject({
      sessionId: SESSION,
      threadId: THREAD,
      cache: EStreamCacheOutcome.Restored,
      afterSeq: 3,
      afterHash: headOf(events).hash,
    })
    expect(reopened.getSnapshot().events).toHaveLength(3)
  })

  it('keeps the session and its sibling threads out of reach', async () => {
    const device = memorySessionLog()
    const main = mintUserEvents({ count: 2 })
    const sibling = threadSessionLog({ log: device, threadId: 'agent-2' })
    const agent = threadSessionLog({ log: device, threadId: THREAD })
    await device.appendPage({ sessionId: SESSION, events: main })
    await sibling.appendPage({ sessionId: SESSION, events: main })
    await agent.appendPage({ sessionId: SESSION, events: mintUserEvents({ count: 1 }) })

    expect(await agent.readTail({ sessionId: SESSION, count: 9 })).toHaveLength(1)
    expect(await agent.listSessions()).toEqual([SESSION])

    await agent.deleteSession(SESSION)
    expect(await agent.readTail({ sessionId: SESSION, count: 9 })).toEqual([])
    await agent.appendPage({ sessionId: SESSION, events: main })
    await agent.clear()
    expect(await agent.listSessions()).toEqual([])
    expect(await device.readTail({ sessionId: SESSION, count: 9 })).toEqual(main)
    expect(await sibling.readTail({ sessionId: SESSION, count: 9 })).toEqual(main)
  })

  it('reports the store the device log lives in', async () => {
    const device = { ...memorySessionLog(), storeId: async () => 'store-1' }

    expect(await threadSessionLog({ log: device, threadId: THREAD }).storeId?.()).toBe('store-1')
  })
})
