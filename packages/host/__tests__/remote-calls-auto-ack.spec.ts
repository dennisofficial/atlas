import { describe, expect, it } from 'bun:test'

import { ECallStatus } from '@dltech/atlas-protocol'
import { createInMemoryDaemon, inMemoryDaemonToken } from '@dltech/atlas-protocol/testing'

import { RemoteCalls, runInCallScope, systemTimers, type DaemonConnector } from '../src'

const SANDBOX = 'atlas-v2-auto-ack'
const SECRET = 'auto-ack-secret'

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const until = async (ready: () => boolean, what: string): Promise<void> => {
  for (let waited = 0; waited < 2_000; waited += 5) {
    if (ready()) return
    await sleep(5)
  }
  throw new Error(`timed out waiting for ${what}`)
}

const pair = async () => {
  const daemon = await createInMemoryDaemon({
    version: 'test',
    sandboxName: SANDBOX,
    secret: SECRET,
  })
  const calls = new RemoteCalls({
    sessionId: 's-auto-ack',
    token: inMemoryDaemonToken({ secret: SECRET, sandboxName: SANDBOX }),
    connector: () =>
      Promise.resolve<DaemonConnector>((handlers) => Promise.resolve(daemon.connectRaw(handlers))),
    timers: systemTimers,
    onFenced: () => {},
  })
  calls.open({ epoch: 1 })
  await calls.ready()
  return { daemon, calls }
}

const journaled = { op: 'mkdir', path: '/made' } as const

describe('the host acks an unscoped call once it has the result', () => {
  it('leaves no record for a successful call made outside a tool scope', async () => {
    const { daemon, calls } = await pair()
    try {
      const result = await calls.invoke({ key: 'loose-ok', op: journaled })
      expect(result.status).toBe(ECallStatus.Ok)

      await until(() => daemon.callStore().journalOf('loose-ok') === undefined, 'the ack')

      expect(daemon.callStore().journalOf('loose-ok')).toBeUndefined()
    } finally {
      calls.close()
      await daemon.stop()
    }
  })

  it('leaves no record for a failed call made outside a tool scope', async () => {
    const { daemon, calls } = await pair()
    try {
      const result = await calls.invoke({
        key: 'loose-bad',
        op: { op: 'rename', from: '/nope', to: '/made' },
      })
      expect(result.status).toBe(ECallStatus.Failed)

      await until(() => daemon.callStore().journalOf('loose-bad') === undefined, 'the ack')
    } finally {
      calls.close()
      await daemon.stop()
    }
  })

  it('keeps the record of a call made inside a tool scope', async () => {
    const { daemon, calls } = await pair()
    try {
      const result = await runInCallScope({
        scopeKey: 'call-scope',
        body: () => calls.invoke({ key: 'call-scope.0', op: journaled }),
      })
      expect(result.status).toBe(ECallStatus.Ok)

      await sleep(50)

      expect(daemon.callStore().journalOf('call-scope.0')).toBeDefined()
    } finally {
      calls.close()
      await daemon.stop()
    }
  })

  it('keeps the record of a call whose caller acks itself', async () => {
    const { daemon, calls } = await pair()
    try {
      await calls.invoke({ key: 'owned', op: journaled, callerAcks: true })

      await sleep(50)

      expect(daemon.callStore().journalOf('owned')).toBeDefined()
    } finally {
      calls.close()
      await daemon.stop()
    }
  })

  it('keeps the record of a call it handed off to the next holder', async () => {
    const { daemon, calls } = await pair()
    try {
      const pending = calls.invoke({
        key: 'handed',
        op: { op: 'exec', argv: ['/bin/sh', '-c', 'sleep 5'] },
        detachOnHandoff: true,
      })
      await until(() => daemon.callStore().journalOf('handed') !== undefined, 'the journal')

      calls.handoff()
      const result = await pending
      expect(result.status).toBe(ECallStatus.Ok)
      await sleep(50)

      expect(daemon.callStore().journalOf('handed')).toBeDefined()
    } finally {
      calls.close()
      await daemon.stop()
    }
  })
})
