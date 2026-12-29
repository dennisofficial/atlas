import { describe, expect, it } from 'bun:test'

import { EPodPowerPhase, podPowerOf, type PodPowerFacts } from '../pod-power'

const AT = '2026-11-26T10:00:00.000Z'

const factsOf = (over: Partial<PodPowerFacts> = {}): PodPowerFacts => ({
  sandboxStatus: undefined,
  sandboxStatusAt: undefined,
  sandboxStatusReason: null,
  parkError: null,
  ...over,
})

describe('podPowerOf', () => {
  it.each([
    ['waking', EPodPowerPhase.Starting],
    ['starting', EPodPowerPhase.Starting],
    ['restarting', EPodPowerPhase.Starting],
    ['provisioning', EPodPowerPhase.Starting],
    ['running', EPodPowerPhase.Running],
    ['updating', EPodPowerPhase.Starting],
    ['stopping', EPodPowerPhase.Stopping],
    ['deleting', EPodPowerPhase.Stopping],
    ['sleeping', EPodPowerPhase.Asleep],
    ['stopped', EPodPowerPhase.Asleep],
    ['deleted', EPodPowerPhase.Asleep],
    ['failed', EPodPowerPhase.Failed],
    ['error', EPodPowerPhase.Failed],
  ])('reports the phase Agent37 reports for a %s sandbox', (sandboxStatus, phase) => {
    expect(podPowerOf(factsOf({ sandboxStatus, sandboxStatusAt: AT }))).toEqual({
      phase,
      since: AT,
    })
  })

  it('reports a phase nobody has reported as unknown', () => {
    expect(podPowerOf(factsOf())).toEqual({ phase: EPodPowerPhase.Unknown })
    expect(podPowerOf(factsOf({ sandboxStatus: 'queued' }))).toEqual({
      phase: EPodPowerPhase.Unknown,
    })
  })

  it('carries a park error without deciding the phase', () => {
    expect(podPowerOf(factsOf({ sandboxStatus: 'running', parkError: 'sleep failed' }))).toEqual({
      phase: EPodPowerPhase.Running,
      error: 'sleep failed',
    })
    expect(podPowerOf(factsOf({ parkError: 'sleep failed' }))).toEqual({
      phase: EPodPowerPhase.Unknown,
      error: 'sleep failed',
    })
  })

  it('keeps a start fresh while Agent37 reports no reason for it', () => {
    expect(podPowerOf(factsOf({ sandboxStatus: 'waking', sandboxStatusAt: AT }))).toEqual({
      phase: EPodPowerPhase.Starting,
      since: AT,
    })
    expect(podPowerOf(factsOf({ sandboxStatus: 'starting', sandboxStatusAt: AT }))).toEqual({
      phase: EPodPowerPhase.Starting,
      since: AT,
    })
    expect(podPowerOf(factsOf({ sandboxStatus: 'running', sandboxStatusReason: 'stale' }))).toEqual(
      { phase: EPodPowerPhase.Running },
    )
  })

  it('fails an asleep instance that carries the reason Agent37 gave up on', () => {
    const gaveUp = 'The operation timed out before the instance was ready.'

    expect(
      podPowerOf(
        factsOf({ sandboxStatus: 'sleeping', sandboxStatusAt: AT, sandboxStatusReason: gaveUp }),
      ),
    ).toEqual({ phase: EPodPowerPhase.Failed, since: AT })
    expect(
      podPowerOf(
        factsOf({ sandboxStatus: 'stopped', sandboxStatusAt: AT, sandboxStatusReason: gaveUp }),
      ),
    ).toEqual({ phase: EPodPowerPhase.Failed, since: AT })
  })

  it('keeps an asleep instance asleep while it carries no reason', () => {
    expect(podPowerOf(factsOf({ sandboxStatus: 'sleeping', sandboxStatusAt: AT }))).toEqual({
      phase: EPodPowerPhase.Asleep,
      since: AT,
    })
    expect(
      podPowerOf(
        factsOf({ sandboxStatus: 'sleeping', sandboxStatusAt: AT, sandboxStatusReason: '' }),
      ),
    ).toEqual({ phase: EPodPowerPhase.Asleep, since: AT })
  })

  it('keeps a deleted instance asleep even when it carries a reason', () => {
    expect(
      podPowerOf(
        factsOf({ sandboxStatus: 'deleted', sandboxStatusAt: AT, sandboxStatusReason: 'expired' }),
      ),
    ).toEqual({ phase: EPodPowerPhase.Asleep, since: AT })
  })

  it('keeps a start Agent37 is still working on as starting, whatever the reason says', () => {
    const stale = 'The operation timed out before the instance was ready.'

    expect(
      podPowerOf(
        factsOf({ sandboxStatus: 'waking', sandboxStatusAt: AT, sandboxStatusReason: stale }),
      ),
    ).toEqual({ phase: EPodPowerPhase.Starting, since: AT })
    expect(
      podPowerOf(
        factsOf({ sandboxStatus: 'starting', sandboxStatusAt: AT, sandboxStatusReason: stale }),
      ),
    ).toEqual({ phase: EPodPowerPhase.Starting, since: AT })
    expect(
      podPowerOf(
        factsOf({ sandboxStatus: 'provisioning', sandboxStatusAt: AT, sandboxStatusReason: stale }),
      ),
    ).toEqual({ phase: EPodPowerPhase.Starting, since: AT })
  })

  it.each(['provisioning', 'starting', 'waking', 'updating', 'restarting'])(
    'maps a %s sandbox to starting whatever its reason and however long ago it began',
    (sandboxStatus) => {
      const longAgo = '2026-11-01T00:00:00.000Z'
      for (const sandboxStatusReason of [null, '', 'timeout on start'])
        for (const sandboxStatusAt of [AT, longAgo])
          expect(
            podPowerOf(factsOf({ sandboxStatus, sandboxStatusAt, sandboxStatusReason })),
          ).toEqual({ phase: EPodPowerPhase.Starting, since: sandboxStatusAt })
    },
  )
})
