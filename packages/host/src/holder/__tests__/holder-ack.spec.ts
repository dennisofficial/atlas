import { describe, expect, it } from 'bun:test'

import { flushUntil, makeRig, seedSession, SESSION } from './holder-rig'

describe('SessionHolder daemon ack probe on claim (F9)', () => {
  it('a result whose ack was lost is acked on the next claim instead of rerun', async () => {
    const a = await makeRig({
      script: [
        { calls: [{ callId: 'call-1', name: 'bash', input: { command: 'echo one' } }] },
        { text: 'after the call' },
      ],
    })
    await seedSession(a)

    let dropping = true
    let droppedAck = false
    const originalConnect = a.daemon.connectRaw.bind(a.daemon)
    a.daemon.connectRaw = (handlers) => {
      const socket = originalConnect(handlers)
      const send = socket.send.bind(socket)
      socket.send = (text) => {
        if (dropping && text.includes('"ack"')) {
          droppedAck = true
          return
        }
        send(text)
      }
      return socket
    }

    await a.holder.start()
    await a.post('run it')
    await a.wake()
    const resultSaw = await flushUntil({
      check: async () =>
        droppedAck && (await a.events()).some((event) => event.type === 'tool-result'),
    })
    expect(resultSaw).toBe(true)
    expect(a.runCount()).toBe(1)

    const epochA = (await a.plane.currentLease({ sessionId: SESSION })).lease.epoch
    await a.holder.discard()
    a.presence.lose()
    dropping = false
    a.clock.advance(31_000)

    const b = await makeRig({
      plane: a.plane,
      store: a.store,
      bus: a.bus,
      clock: a.clock,
      daemon: a.daemon,
      script: [{ text: 'collected' }],
    })
    await b.holder.start()
    await a.post('are you there')
    await a.bus.wake(SESSION)
    const done = await flushUntil({
      check: async () =>
        (await a.events()).some((event) => event.type === 'assistant-said' && event.epoch > epochA),
      attempts: 200,
    })
    expect(done).toBe(true)
    const acked = await flushUntil({
      check: () => b.runtimes.some((runtime) => runtime.ackedScopes.includes('call-1')),
    })
    expect(acked).toBe(true)
    expect(a.runCount()).toBe(1)
    expect((await a.events()).filter((event) => event.type === 'tool-result')).toHaveLength(1)
  }, 15_000)
})
