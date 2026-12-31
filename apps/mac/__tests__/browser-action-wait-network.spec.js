import { describe, expect, setSystemTime, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { NETWORK_LIMIT, STALE_REQUEST_MS, eventLogOf } from '../browser-cdp-events.js'
import { emitCdp, fakeContents } from './browser-action-fixture.js'

const run = (fake, input) => runBrowserAction({ webContents: fake.contents, input, animate: false })

const idleWait = (fake, timeoutMs = 2000) =>
  run(fake, { action: 'wait', networkIdle: true, timeoutMs })

const headOf = (result) => result.message.split('\n')[0]

const request = ({
  fake,
  requestId,
  type = 'XHR',
  url = 'https://api.example.com/v1/data',
  sessionId,
}) =>
  emitCdp({
    state: fake.state,
    method: 'Network.requestWillBeSent',
    params: { requestId, type, request: { url, method: 'GET' } },
    sessionId,
  })

const finished = ({ fake, requestId }) =>
  emitCdp({ state: fake.state, method: 'Network.loadingFinished', params: { requestId } })

const requestedAgo = ({ fake, requestId, ms, type }) => {
  setSystemTime(new Date(Date.now() - ms))
  request({ fake, requestId, type })
  setSystemTime()
}

const attached = async () => {
  const fake = fakeContents()
  await run(fake, { action: 'snapshot' })
  return fake
}

describe('waiting for the network to go quiet', () => {
  test('succeeds at once when nothing is in flight', async () => {
    const fake = await attached()
    const result = await idleWait(fake)
    expect(result.ok).toBe(true)
    expect(headOf(result)).toMatch(/^Waited \d+ ms for the network to go quiet\.$/)
  })

  test('waits for the quiet window after the last request finishes', async () => {
    const fake = await attached()
    request({ fake, requestId: 'r1' })
    setTimeout(() => finished({ fake, requestId: 'r1' }), 80)
    const startedAt = Date.now()
    const result = await idleWait(fake, 3000)
    expect(result.ok).toBe(true)
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(500)
  })

  test('tracks each resource type under the name CDP sends', async () => {
    for (const type of ['Document', 'XHR', 'Fetch', 'Script']) {
      const fake = await attached()
      request({ fake, requestId: `r-${type}`, type })
      const result = await idleWait(fake, 60)
      expect(result.message).toContain('the network was still busy')
    }
  })

  test('never holds for pings, event streams, sockets or media', async () => {
    for (const type of ['Ping', 'EventSource', 'WebSocket', 'Media']) {
      const fake = await attached()
      request({ fake, requestId: type, type })
      expect(headOf(await idleWait(fake))).toMatch(/for the network to go quiet\.$/)
    }
  })

  test('does not hold for a request that has been in flight for several seconds', async () => {
    for (const type of ['XHR', 'Fetch', 'Script']) {
      const fake = await attached()
      requestedAgo({ fake, requestId: 'stream', type, ms: STALE_REQUEST_MS + 1000 })
      expect(headOf(await idleWait(fake))).toMatch(/for the network to go quiet\.$/)
    }
  })

  test('still holds for a request younger than that', async () => {
    const fake = await attached()
    requestedAgo({ fake, requestId: 'slow', ms: STALE_REQUEST_MS - 2000 })
    const result = await idleWait(fake, 60)
    expect(result.message).toContain('the network was still busy')
  })

  test('keeps waiting on a request older than the wait budget', async () => {
    const fake = await attached()
    request({ fake, requestId: 'old' })
    await new Promise((resolve) => setTimeout(resolve, 120))
    const result = await idleWait(fake, 60)
    expect(result.message).toContain('the network was still busy')
  })

  test('does not keep requests that never report a finish without bound', async () => {
    const fake = await attached()
    for (let index = 0; index < NETWORK_LIMIT + 100; index += 1)
      request({ fake, requestId: `worker-${index}` })
    const log = eventLogOf({ webContents: fake.contents })
    expect(log.inflight().length).toBeLessThanOrEqual(NETWORK_LIMIT)
  })

  test('forgets the requests of a frame target that detached', async () => {
    const fake = await attached()
    request({ fake, requestId: 'f1', sessionId: 'S9' })
    emitCdp({ state: fake.state, method: 'Target.detachedFromTarget', params: { sessionId: 'S9' } })
    expect((await idleWait(fake)).ok).toBe(true)
  })
})

describe('a network that stays busy', () => {
  test('names the request still in flight and goes on', async () => {
    const fake = await attached()
    request({ fake, requestId: 'r1', url: 'https://api.example.com/v1/slow?token=secret' })
    const result = await idleWait(fake, 80)
    expect(result.ok).toBe(true)
    expect(headOf(result)).toBe(
      'Waited 80 ms; the network was still busy: api.example.com/v1/slow.',
    )
  })

  test('names at most three of them', async () => {
    const fake = await attached()
    for (const path of ['a', 'b', 'c', 'd', 'e'])
      request({ fake, requestId: path, url: `https://api.example.com/${path}` })
    expect(headOf(await idleWait(fake, 80))).toBe(
      'Waited 80 ms; the network was still busy: api.example.com/a, api.example.com/b, api.example.com/c and 2 more.',
    )
  })

  test('names the requests that kept it busy once they have finished', async () => {
    const fake = await attached()
    const beat = () => {
      request({ fake, requestId: 'beat', url: 'https://telemetry.example.com/collect' })
      finished({ fake, requestId: 'beat' })
    }
    beat()
    const chatter = setInterval(beat, 40)
    const result = await idleWait(fake, 200)
    clearInterval(chatter)
    expect(result.ok).toBe(true)
    expect(result.message).toContain('still busy: telemetry.example.com/collect.')
  })
})
