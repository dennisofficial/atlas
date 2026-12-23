import { GlobalRegistrator } from '@happy-dom/global-registrator'
import type { ApiClient } from '@dltech/atlas-api-router'
import {
  COALESCE_FLUSH_MS,
  createStreamConnection,
  memorySessionLog,
} from '@dltech/atlas-client/stream'
import {
  createFakeScheduler,
  createFakeTransport,
  eventsMessage,
  mintEvents,
  settle,
} from '@dltech/atlas-client/stream-fixture'
import { EStreamCacheOutcome } from '@dltech/atlas-protocol'
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

const clock = createFakeScheduler()
const device = memorySessionLog()

const connect = () => {
  const fakes = createFakeTransport()
  const connection = createStreamConnection({
    transport: fakes.transport,
    scheduler: clock.scheduler,
  })
  return { fakes, connection }
}

let { fakes, connection } = connect()

mock.module('../session-stream', () => ({
  sessionStream: () => connection,
  sessionLog: () => device,
}))

const { useSession } = await import('../use-session')

const api = {} as ApiClient

const mount = async (threadId: string) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  const root = createRoot(container)
  const Probe = () => {
    useSession({ sessionId: 'session-1', threadId, api })
    return null
  }
  await act(async () => root.render(<Probe />))
  await settle()
  return { unmount: () => act(async () => root.unmount()) }
}

beforeAll(() => {
  GlobalRegistrator.register()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

describe('useSession', () => {
  it('reopens a seen sub-agent from the device after a restart', async () => {
    const first = await mount('agent-1')
    const events = mintEvents({ bodies: [{ type: 'user-said', text: 'working' }] })
    await act(async () => {
      fakes.follows[0]?.handlers.handleFrame(eventsMessage({ id: 's1', events, live: true }))
      clock.advance(COALESCE_FLUSH_MS)
      await settle()
    })
    await first.unmount()
    await settle()

    ;({ fakes, connection } = connect())
    const second = await mount('agent-1')

    expect(fakes.follows[0]?.input).toMatchObject({
      threadId: 'agent-1',
      cache: EStreamCacheOutcome.Restored,
      afterSeq: 1,
    })
    await second.unmount()
  })
})
