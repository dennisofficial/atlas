import { describe, expect, it } from 'bun:test'

import { createInMemoryDaemon, inMemoryDaemonToken } from '@dltech/atlas-protocol/testing'

import { RemoteCalls, runInCallScope, systemTimers, type DaemonConnector } from '../src'

const SANDBOX = 'atlas-v2-handoff-scope'
const SECRET = 'handoff-scope-secret'

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const pair = async () => {
  const daemon = await createInMemoryDaemon({
    version: 'test',
    sandboxName: SANDBOX,
    secret: SECRET,
  })
  const calls = new RemoteCalls({
    sessionId: 's-handoff-scope',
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

const mkdir = { op: 'mkdir', path: '/made-after-the-handoff' } as const

describe('a call opened after its host handed the session over', () => {
  it('never reaches the pod when it belongs to a scope the next host replays', async () => {
    const { daemon, calls } = await pair()
    try {
      calls.handoff()
      void runInCallScope({
        scopeKey: 'setup:clone',
        body: () => calls.invoke({ key: 'setup:clone.6', op: mkdir }),
      })
      await sleep(50)

      expect(daemon.callStore().journalOf('setup:clone.6')).toBeUndefined()
    } finally {
      calls.close()
      await daemon.stop()
    }
  })

  it('still reaches the pod when no other host will replay it', async () => {
    const { daemon, calls } = await pair()
    try {
      calls.handoff()
      void calls.invoke({ key: 'host-own', op: mkdir })
      await sleep(50)

      expect(daemon.callStore().journalOf('host-own')).toBeDefined()
    } finally {
      calls.close()
      await daemon.stop()
    }
  })
})
