import { describe, expect, it } from 'bun:test'

import {
  sandboxStatusIsAsleep,
  sandboxStatusIsStale,
  sandboxStatusIsTransitional,
  sandboxStatusReadDue,
  SANDBOX_STATUS_READ_WINDOW_MS,
  SANDBOX_STATUS_STALE_AFTER_MS,
  type SandboxStatusFacts,
} from '../sandbox-status-refresh'

const NOW = Date.parse('2026-12-03T19:25:00.000Z')

const factsOf = (over: Partial<SandboxStatusFacts> = {}): SandboxStatusFacts => ({
  sandboxStatus: 'waking',
  sandboxStatusAt: new Date(NOW - 5_000).toISOString(),
  wakeRequested: false,
  now: NOW,
  ...over,
})

describe('sandboxStatusIsStale', () => {
  it('keeps a transitional status younger than the stale window', () => {
    expect(sandboxStatusIsStale(factsOf())).toBe(false)
  })

  it('refreshes a transitional status older than the stale window', () => {
    expect(
      sandboxStatusIsStale(
        factsOf({
          sandboxStatus: 'waking',
          sandboxStatusAt: new Date(NOW - SANDBOX_STATUS_STALE_AFTER_MS - 1).toISOString(),
        }),
      ),
    ).toBe(true)
  })

  it.each(['waking', 'starting', 'stopping'])('counts %s as transitional', (status) => {
    expect(
      sandboxStatusIsStale(
        factsOf({
          sandboxStatus: status,
          sandboxStatusAt: new Date(NOW - SANDBOX_STATUS_STALE_AFTER_MS - 1).toISOString(),
        }),
      ),
    ).toBe(true)
  })

  it('never refreshes a settled status that no wake is waiting on', () => {
    expect(
      sandboxStatusIsStale(
        factsOf({
          sandboxStatus: 'running',
          sandboxStatusAt: new Date(NOW - 600_000).toISOString(),
        }),
      ),
    ).toBe(false)
    expect(
      sandboxStatusIsStale(
        factsOf({
          sandboxStatus: 'sleeping',
          sandboxStatusAt: new Date(NOW - 600_000).toISOString(),
        }),
      ),
    ).toBe(false)
  })

  it('refreshes a sleeping status once a wake is waiting on it', () => {
    expect(
      sandboxStatusIsStale(
        factsOf({
          sandboxStatus: 'sleeping',
          sandboxStatusAt: new Date(NOW - 600_000).toISOString(),
          wakeRequested: true,
        }),
      ),
    ).toBe(true)
    expect(
      sandboxStatusIsStale(
        factsOf({
          sandboxStatus: 'stopped',
          sandboxStatusAt: new Date(NOW - 600_000).toISOString(),
          wakeRequested: true,
        }),
      ),
    ).toBe(true)
  })

  it.each(['running', 'failed', 'deleting', 'deleted'])(
    'never refreshes a %s status, even while a wake is waiting on it',
    (sandboxStatus) => {
      expect(
        sandboxStatusIsStale(
          factsOf({
            sandboxStatus,
            sandboxStatusAt: new Date(NOW - 600_000).toISOString(),
            wakeRequested: true,
          }),
        ),
      ).toBe(false)
    },
  )

  it('refreshes a transitional status that carries no read time', () => {
    expect(sandboxStatusIsStale(factsOf({ sandboxStatusAt: null }))).toBe(true)
  })

  it('has nothing to refresh for a session with no sandbox status', () => {
    expect(sandboxStatusIsStale(factsOf({ sandboxStatus: null, sandboxStatusAt: null }))).toBe(
      false,
    )
    expect(
      sandboxStatusIsStale(
        factsOf({ sandboxStatus: null, sandboxStatusAt: null, wakeRequested: true }),
      ),
    ).toBe(false)
  })
})

describe('sandboxStatusIsTransitional', () => {
  it.each(['waking', 'starting', 'stopping'])('counts %s', (status) => {
    expect(sandboxStatusIsTransitional(status)).toBe(true)
  })

  it('leaves a settled status and a missing one alone', () => {
    expect(sandboxStatusIsTransitional('running')).toBe(false)
    expect(sandboxStatusIsTransitional('sleeping')).toBe(false)
    expect(sandboxStatusIsTransitional(null)).toBe(false)
  })
})

describe('sandboxStatusIsAsleep', () => {
  it.each(['sleeping', 'stopped'])('counts %s', (status) => {
    expect(sandboxStatusIsAsleep(status)).toBe(true)
  })

  it.each(['running', 'stopping', 'waking', 'failed', 'deleting', 'deleted', '', null, undefined])(
    'leaves %p out',
    (status) => {
      expect(sandboxStatusIsAsleep(status)).toBe(false)
    },
  )
})

describe('sandboxStatusReadDue', () => {
  it('reads a session that was never read', () => {
    expect(sandboxStatusReadDue({ lastReadAt: undefined, now: NOW })).toBe(true)
  })

  it('skips a read inside the window', () => {
    expect(
      sandboxStatusReadDue({ lastReadAt: NOW - SANDBOX_STATUS_READ_WINDOW_MS + 1, now: NOW }),
    ).toBe(false)
  })

  it('reads again once the window has passed', () => {
    expect(
      sandboxStatusReadDue({ lastReadAt: NOW - SANDBOX_STATUS_READ_WINDOW_MS, now: NOW }),
    ).toBe(true)
  })
})
