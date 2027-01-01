import { expect, test } from 'bun:test'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { WebSocket } from 'ws'

import { attachMacLinkSocket } from '../socket'

test('forgets a Mac that disconnects while it is still being attached', async () => {
  const attaching = Promise.withResolvers<void>()
  const attachMayEnd = Promise.withResolvers<void>()
  const closedOnce = Promise.withResolvers<void>()
  const detachedAfterAttach = Promise.withResolvers<void>()
  let attached = false
  let keepalives = 0
  const server = createServer()
  const socket = attachMacLinkSocket({
    server,
    verify: { verify: async () => ({ userId: 'u1', sessionId: 's1', email: 'd@example.com' }) },
    registry: {
      attach: async () => {
        attaching.resolve()
        await attachMayEnd.promise
        attached = true
      },
      detach: async () => {
        if (attached) detachedAfterAttach.resolve()
        else closedOnce.resolve()
      },
      activity: async () => undefined,
      handleSocketFrame: async () => undefined,
      touch: async () => undefined,
    },
    timers: {
      setInterval: ((handler: () => void, ms: number) => {
        keepalives += 1
        return setInterval(handler, ms)
      }) as unknown as typeof setInterval,
      clearInterval,
      setTimeout,
      clearTimeout,
    },
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo

  const mac = new WebSocket(`ws://127.0.0.1:${port}/mac-link`, {
    headers: { authorization: 'Bearer good' },
  })
  mac.on('open', () =>
    mac.send(
      JSON.stringify({ type: 'hello', v: 1, token: 'good', deviceId: 'd1', appVersion: '1.0.0' }),
    ),
  )
  await attaching.promise
  mac.terminate()
  await closedOnce.promise
  attachMayEnd.resolve()
  await detachedAfterAttach.promise

  expect(keepalives).toBe(0)
  await socket.close()
  server.close()
})
