import { afterEach, describe, expect, it } from 'bun:test'

import { EPodOrigin } from '@dltech/atlas-core'
import { EPodStart } from '@dltech/atlas-pods/sandbox/sandbox-provider'

import { closeOpenedSessions, daemonOf, FakeSandbox, sessionOf, until } from './daemon-session-rig'

afterEach(closeOpenedSessions)

describe('daemonSessionOf daemon check', () => {
  it('settles after the restart a mismatched daemon needs', async () => {
    const daemon = daemonOf({ reply: { version: 'old' } })
    const sandbox = new FakeSandbox(() => daemon.url, true)
    const restart = Promise.withResolvers<void>()
    sandbox.verifyGate = restart.promise
    const { session } = sessionOf({ daemon, sandbox })

    await session.calls.ready()
    let settled = false
    void session.daemonChecked().then(() => {
      settled = true
    })
    await Bun.sleep(30)
    expect(settled).toBe(false)
    restart.resolve()
    await until(() => settled)
    expect(settled).toBe(true)
  })

  it('rejects with the reason the check failed', async () => {
    const daemon = daemonOf({ reply: { version: 'newer' } })
    const sandbox = new FakeSandbox(() => daemon.url, true)
    sandbox.verifyFailure = new Error('newer than this host speaks')
    const { session } = sessionOf({ daemon, sandbox })

    await session.calls.ready()
    await expect(session.daemonChecked()).rejects.toThrow('newer than this host speaks')
  })

  it('checks again on the next ask after a failure', async () => {
    const daemon = daemonOf({ reply: { version: 'newer' } })
    const sandbox = new FakeSandbox(() => daemon.url, true)
    sandbox.verifyFailure = new Error('restart failed')
    const { session } = sessionOf({ daemon, sandbox })

    await session.calls.ready()
    await expect(session.daemonChecked()).rejects.toThrow('restart failed')
    sandbox.verifyFailure = undefined
    await session.daemonChecked()
    expect(sandbox.verified).toHaveLength(2)
  })

  it('does no check when the wake already probed the version', async () => {
    const daemon = daemonOf({ reply: { version: 'v' } })
    const sandbox = new FakeSandbox(() => daemon.url, false)
    const { session } = sessionOf({ daemon, sandbox })

    await session.calls.ready()
    await session.daemonChecked()
    expect(sandbox.verified).toEqual([])
  })
})

describe('daemonSessionOf pod origin', () => {
  const originAfterWake = async (start: EPodStart | undefined): Promise<EPodOrigin> => {
    const daemon = daemonOf({ reply: { version: 'v' } })
    const sandbox = new FakeSandbox(() => daemon.url, false)
    sandbox.start = start
    const { session } = sessionOf({ daemon, sandbox })
    await session.calls.ready()
    return session.podOrigin()
  }

  it('is created for a pod this wake created', async () => {
    expect(await originAfterWake(EPodStart.Created)).toBe(EPodOrigin.Created)
  })

  it('is resumed for a pod that woke, was running or was repaired', async () => {
    for (const start of [EPodStart.Woke, EPodStart.Running, EPodStart.Repaired]) {
      expect(await originAfterWake(start)).toBe(EPodOrigin.Resumed)
    }
  })

  it('is unknown when the provider does not say', async () => {
    expect(await originAfterWake(undefined)).toBe(EPodOrigin.Unknown)
  })
})
