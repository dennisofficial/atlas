import { describe, expect, it } from 'bun:test'

import { rewakingConnector } from '../rewaking-connector'

const endpoint = { url: 'ws://127.0.0.1:1', token: 't', sandboxName: 'n' }

describe('rewakingConnector', () => {
  it('holds the connection until the daemon settles', async () => {
    const settled = Promise.withResolvers<void>()
    const connector = rewakingConnector({
      sessionId: 's',
      first: Promise.resolve(endpoint),
      wake: async () => endpoint,
      signal: new AbortController().signal,
      daemonSettled: () => settled.promise,
    })
    let ready = false
    const waiting = connector().then(() => {
      ready = true
    })
    await Bun.sleep(20)
    expect(ready).toBe(false)

    settled.resolve()
    await waiting
    expect(ready).toBe(true)
  })

  it('retries a failed connect once after the recovery says the daemon is up', async () => {
    let recoveries = 0
    const connector = rewakingConnector({
      sessionId: 's',
      first: Promise.resolve(endpoint),
      wake: async () => endpoint,
      signal: new AbortController().signal,
      recoverConnect: async () => {
        recoveries += 1
        return recoveries === 1
      },
    })
    const connect = await connector()
    const handlers = { onText: () => {}, onClose: () => {}, signal: new AbortController().signal }

    await expect(connect(handlers)).rejects.toThrow()
    expect(recoveries).toBe(1)
    await expect(connect(handlers)).rejects.toThrow()
    expect(recoveries).toBe(2)
  })

  it('surfaces the connect error when the recovery itself fails', async () => {
    const connector = rewakingConnector({
      sessionId: 's',
      first: Promise.resolve(endpoint),
      wake: async () => endpoint,
      signal: new AbortController().signal,
      recoverConnect: async () => {
        throw new Error('agent37 gone')
      },
    })
    const connect = await connector()

    await expect(
      connect({ onText: () => {}, onClose: () => {}, signal: new AbortController().signal }),
    ).rejects.toThrow('failed')
  })
})
