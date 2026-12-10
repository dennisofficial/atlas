import { describe, expect, it } from 'bun:test'

import { ARCHIVE_SETTLE_CAP_MS } from '../drain-cap'
import { settleArchivedCrewOf } from '../held-archive-stop'
import type { HeldSessionDeps } from '../held-session-deps'
import { FakeClock } from './rig-fakes'

const depsOf = (clock: FakeClock): HeldSessionDeps =>
  ({
    sessionId: 'session-rig',
    timers: clock,
    ids: { nextRunId: () => 'run-settle' },
  }) as unknown as HeldSessionDeps

describe('settling the crew of an archived session', () => {
  it('reports settled once every sub-agent has stopped', async () => {
    const clock = new FakeClock()
    const settled = await settleArchivedCrewOf({
      deps: depsOf(clock),
      record: undefined,
      runtime: undefined,
      stopAll: async () => undefined,
    })

    expect(settled).toBe(true)
  })

  it('gives up after the settle cap so the holder can hand the session back', async () => {
    const clock = new FakeClock()
    const pending = settleArchivedCrewOf({
      deps: depsOf(clock),
      record: undefined,
      runtime: undefined,
      stopAll: () => new Promise<void>(() => undefined),
    })

    clock.advance(ARCHIVE_SETTLE_CAP_MS - 1)
    await Promise.resolve()
    clock.advance(1)

    expect(await pending).toBe(false)
  })
})
