import { expect, it } from 'bun:test'
import { ECallStatus } from '@dltech/atlas-protocol'
import { createInMemoryDaemon, inMemoryDaemonToken } from '@dltech/atlas-protocol/testing'

import { RemoteCalls } from '../..'
import { fakeTimers } from '../../testing'

it('resumes a missing foreground result from its output cursor even when pongs keep arriving', async () => {
  const auth = { sandboxName: 'noisy', secret: 'test' }
  const daemon = await createInMemoryDaemon({ ...auth, version: 'test' })
  const timers = fakeTimers()
  let connections = 0
  const firstDrop = Promise.withResolvers<void>()
  const secondDrop = Promise.withResolvers<void>()
  const output: string[] = []
  const first = 'a'.repeat(65_535)
  const calls = new RemoteCalls({
    sessionId: 'noisy-session',
    token: inMemoryDaemonToken(auth),
    timers,
    onFenced: () => {},
    connector: async () => async (handlers) => {
      const connection = ++connections
      return daemon.connectRaw({
        onClose: handlers.onClose,
        onText(text) {
          const frame = JSON.parse(text)
          if (frame.kind === 'result' && connection === 1) return firstDrop.resolve()
          if (frame.kind === 'result' && connection === 2) return secondDrop.resolve()
          if (frame.kind === 'output' && connection === 1 && frame.offset > 0) return
          handlers.onText(text)
        },
      })
    },
  })
  try {
    calls.open({ epoch: 1 })
    await calls.ready()
    const result = calls.invoke({
      key: 'test.1',
      op: {
        op: 'exec',
        argv: ['/bin/sh', '-c', `echo ${first}; echo last; exit 7`],
        deadlineMs: 120_000,
        shellId: 'test-shell',
      },
      onOutput: (bytes) => output.push(Buffer.from(bytes).toString()),
    })
    await firstDrop.promise
    expect(output.join('').length).toBe(first.length + 1)
    timers.advance(120_000)
    expect(connections).toBe(1)
    timers.advance(10_000)
    timers.advance(250)
    await secondDrop.promise
    expect(connections).toBe(2)
    timers.advance(10_000)
    timers.advance(250)
    expect(await result).toMatchObject({ status: ECallStatus.Ok, value: { exitCode: 7 } })
    expect(output.join('') === `${first}\nlast\n`).toBe(true)
    expect(daemon.runCount()).toBe(1)
    timers.advance(130_000)
    timers.advance(250)
    expect(connections).toBe(3)
  } finally {
    calls.close()
    await daemon.stop()
  }
})
