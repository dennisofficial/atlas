import { afterEach, describe, expect, it } from 'bun:test'

import { systemTimers } from '@dltech/atlas-host'

import { closeOpenedSessions, daemonOf, FakeSandbox, sessionOf, until } from './daemon-session-rig'

const START_MS = Date.parse('2026-12-01T09:00:00.000Z')

afterEach(closeOpenedSessions)

describe('daemonSessionOf wake', () => {
  it('returns the endpoint without waiting for the wake bookkeeping', async () => {
    const daemon = daemonOf({ reply: { version: 'v' } })
    const sandbox = new FakeSandbox(() => daemon.url, false)
    const bookkeeping = Promise.withResolvers<void>()
    let started = false
    const { session } = sessionOf({
      daemon,
      sandbox,
      onWake: () => {
        started = true
        return bookkeeping.promise
      },
    })

    expect((await session.endpoint).url).toBe(daemon.url)
    await until(() => started)
    expect(started).toBe(true)
    await session.calls.ready()
    bookkeeping.resolve()
  })

  it('logs a bookkeeping failure under runtime.wake and keeps the link', async () => {
    const daemon = daemonOf({ reply: { version: 'v' } })
    const sandbox = new FakeSandbox(() => daemon.url, false)
    const { session, log } = sessionOf({
      daemon,
      sandbox,
      onWake: async () => {
        throw new Error('db down')
      },
    })

    await session.calls.ready()
    await until(() => log.entries.some((entry) => entry.source === 'runtime.wake'))
    expect(log.entries.some((entry) => entry.source === 'runtime.wake')).toBe(true)
  })
})

describe('daemonSessionOf wake start', () => {
  it('hands the wake start instant to the wake tracker, and a fresh one on a re-wake', async () => {
    const daemon = daemonOf({ reply: { version: 'v' } })
    const sandbox = new FakeSandbox(() => daemon.url, false)
    let now = START_MS
    const starts: number[] = []
    const { session } = sessionOf({
      daemon,
      sandbox,
      timers: { now: () => now, ...systemTimers, random: () => 0 },
      onWakeStarted: (started) => starts.push(started.startedAtMs),
    })

    await session.endpoint
    expect(starts).toEqual([START_MS])

    now = START_MS + 120_000
    await session.wake()
    expect(starts).toEqual([START_MS, START_MS + 120_000])
  })
})

describe('daemonSessionOf version check on a resumed wake', () => {
  it('hands the hello version and protocol range to the provider once', async () => {
    const daemon = daemonOf({ reply: { version: 'old', protocol: 7, minProtocol: 6 } })
    const sandbox = new FakeSandbox(() => daemon.url, true)
    const { session } = sessionOf({ daemon, sandbox })

    await session.calls.ready()
    await until(() => sandbox.verified.length > 0)

    expect(sandbox.verified).toEqual([{ version: 'old', protocol: 7, minProtocol: 6 }])
  })

  it('does not check a hello when the wake already probed the version', async () => {
    const daemon = daemonOf({ reply: { version: 'v' } })
    const sandbox = new FakeSandbox(() => daemon.url, false)
    const { session } = sessionOf({ daemon, sandbox })

    await session.calls.ready()
    await Bun.sleep(30)

    expect(sandbox.verified).toEqual([])
  })

  it('logs a failed check instead of dropping the link', async () => {
    const daemon = daemonOf({ reply: { version: 'newer' } })
    const sandbox = new FakeSandbox(() => daemon.url, true)
    sandbox.verifyFailure = new Error('newer than this host speaks')
    const { session, log } = sessionOf({ daemon, sandbox })

    await session.calls.ready()
    await until(() => log.entries.some((entry) => entry.message.includes('version check')))

    expect(log.entries.some((entry) => entry.message.includes('version check'))).toBe(true)
  })
})

describe('daemonSessionOf connect fallback on a resumed wake', () => {
  it('waits for the daemon once, with no hello, then connects again', async () => {
    const daemon = daemonOf({ reply: { version: 'v' }, acceptFrom: 2 })
    const sandbox = new FakeSandbox(() => daemon.url, true)
    const { session } = sessionOf({ daemon, sandbox })

    await session.calls.ready()

    expect(sandbox.verified[0]).toBeUndefined()
    expect(sandbox.verified.length).toBeGreaterThanOrEqual(1)
    expect(sandbox.wakes).toBe(1)
    expect(daemon.connections).toBe(2)
  })

  it('does not wait for the daemon when the wake already probed it', async () => {
    const daemon = daemonOf({ reply: { version: 'v' }, acceptFrom: 2 })
    const sandbox = new FakeSandbox(() => daemon.url, false)
    const { session } = sessionOf({ daemon, sandbox })
    await until(() => daemon.connections >= 1)
    await Bun.sleep(30)

    expect(sandbox.verified).toEqual([])
    session.calls.close()
  })
})
