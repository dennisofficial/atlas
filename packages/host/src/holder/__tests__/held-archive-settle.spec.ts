import { describe, expect, it } from 'bun:test'

import { ARCHIVE_SETTLE_CAP_MS, DRAIN_STREAM_ABORT_CAP_MS } from '../drain-cap'
import { settleArchivedCrewOf, settleArchivedSummaryOf } from '../held-archive-stop'
import type { HeldSessionDeps } from '../held-session-deps'
import { FakeClock } from './rig-fakes'

const depsOf = (clock: FakeClock): HeldSessionDeps =>
  ({
    sessionId: 'session-rig',
    timers: clock,
    ids: { nextRunId: () => 'run-settle' },
  }) as unknown as HeldSessionDeps

describe('settling the summary of an archived session', () => {
  it('abandons the summary before the session is released', async () => {
    const clock = new FakeClock()
    let abandoned = false
    const settled = await settleArchivedSummaryOf({
      deps: depsOf(clock),
      abandon: async () => {
        abandoned = true
      },
    })

    expect(settled).toBe(true)
    expect(abandoned).toBe(true)
  })

  it('gives up after the drain abort cap so the session is still released', async () => {
    const clock = new FakeClock()
    const pending = settleArchivedSummaryOf({
      deps: depsOf(clock),
      abandon: () => new Promise<void>(() => undefined),
    })

    clock.advance(DRAIN_STREAM_ABORT_CAP_MS - 1)
    await Promise.resolve()
    clock.advance(1)

    expect(await pending).toBe(false)
  })
})

describe('settling the crew of an archived session', () => {
  it('reports settled once every sub-agent has stopped', async () => {
    const clock = new FakeClock()
    const settled = await settleArchivedCrewOf({
      deps: depsOf(clock),
      record: undefined,
      runtime: undefined,
      requestStop: async () => undefined,
      settleIdle: async () => undefined,
    })

    expect(settled).toBe(true)
  })

  it('gives up after the settle cap so the holder can hand the session back', async () => {
    const clock = new FakeClock()
    const pending = settleArchivedCrewOf({
      deps: depsOf(clock),
      record: undefined,
      runtime: undefined,
      requestStop: () => new Promise<void>(() => undefined),
      settleIdle: async () => undefined,
    })

    clock.advance(ARCHIVE_SETTLE_CAP_MS - 1)
    await Promise.resolve()
    clock.advance(1)

    expect(await pending).toBe(false)
  })

  it('settles idle children to completion even past the settle cap', async () => {
    const clock = new FakeClock()
    const gate = Promise.withResolvers<void>()
    let idleDone = false
    const pending = settleArchivedCrewOf({
      deps: depsOf(clock),
      record: undefined,
      runtime: undefined,
      requestStop: async () => undefined,
      settleIdle: async () => {
        await gate.promise
        idleDone = true
      },
    })

    for (let round = 0; round < 10; round += 1) await Promise.resolve()
    clock.advance(ARCHIVE_SETTLE_CAP_MS + 1)
    let settledEarly: boolean | undefined
    void pending.then((value) => {
      settledEarly = value
    })
    for (let round = 0; round < 10; round += 1) await Promise.resolve()
    expect(settledEarly).toBeUndefined()

    gate.resolve()
    expect(await pending).toBe(true)
    expect(idleDone).toBe(true)
  })
})
