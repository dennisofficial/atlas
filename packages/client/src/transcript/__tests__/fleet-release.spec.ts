import { describe, expect, it } from 'bun:test'

import { fleetReleasesOf, withFleetReleases, type FleetEvent } from '../fleet-release'

const spawned = (args: { seq: number; agentId: string; group?: string }): FleetEvent => ({
  type: 'agent-spawned',
  seq: args.seq,
  agentId: args.agentId,
  ...(args.group === undefined ? {} : { group: args.group }),
})

const ended = (args: { seq: number; agentId: string; held?: boolean }): FleetEvent => ({
  type: 'agent-ended',
  seq: args.seq,
  agentId: args.agentId,
  at: `2026-10-22T10:00:${String(args.seq).padStart(2, '0')}.000Z`,
  ...(args.held === true ? { held: true } : {}),
})

const restarted = (args: { seq: number; agentId: string }): FleetEvent => ({
  type: 'agent-restarted',
  seq: args.seq,
  agentId: args.agentId,
})

describe('fleetReleasesOf', () => {
  it('releases a held ending at the first later unheld ending of its group', () => {
    const events = [
      spawned({ seq: 1, agentId: 'a', group: 'g1' }),
      spawned({ seq: 2, agentId: 'b', group: 'g1' }),
      ended({ seq: 3, agentId: 'a', held: true }),
      ended({ seq: 4, agentId: 'b' }),
    ]

    expect(fleetReleasesOf(events).get('a')?.seq).toBe(4)
  })

  it('holds a held ending with a sibling still running', () => {
    const events = [
      spawned({ seq: 1, agentId: 'a', group: 'g1' }),
      spawned({ seq: 2, agentId: 'b', group: 'g1' }),
      ended({ seq: 3, agentId: 'a', held: true }),
    ]

    expect(fleetReleasesOf(events).size).toBe(0)
  })

  it('releases two fleets at their own releases', () => {
    const events = [
      spawned({ seq: 1, agentId: 'a1', group: 'g1' }),
      spawned({ seq: 2, agentId: 'b1', group: 'g1' }),
      spawned({ seq: 3, agentId: 'a2', group: 'g2' }),
      spawned({ seq: 4, agentId: 'b2', group: 'g2' }),
      ended({ seq: 5, agentId: 'a1', held: true }),
      ended({ seq: 6, agentId: 'b1' }),
      ended({ seq: 7, agentId: 'a2', held: true }),
      ended({ seq: 8, agentId: 'b2' }),
    ]
    const releases = fleetReleasesOf(events)

    expect(releases.get('a1')?.seq).toBe(6)
    expect(releases.get('a2')?.seq).toBe(8)
  })

  it('does not release a held ending of one group at another group ending', () => {
    const events = [
      spawned({ seq: 1, agentId: 'a1', group: 'g1' }),
      spawned({ seq: 2, agentId: 'a2', group: 'g2' }),
      ended({ seq: 3, agentId: 'a1', held: true }),
      ended({ seq: 4, agentId: 'a2' }),
    ]

    expect(fleetReleasesOf(events).size).toBe(0)
  })

  it('drops the release when the held agent restarts after its ending', () => {
    const events = [
      spawned({ seq: 1, agentId: 'a', group: 'g1' }),
      spawned({ seq: 2, agentId: 'b', group: 'g1' }),
      ended({ seq: 3, agentId: 'a', held: true }),
      restarted({ seq: 4, agentId: 'a' }),
      ended({ seq: 5, agentId: 'b' }),
    ]

    expect(fleetReleasesOf(events).size).toBe(0)
  })

  it('carries the release instant so a report row can be placed there', () => {
    const events = [
      spawned({ seq: 1, agentId: 'a', group: 'g1' }),
      spawned({ seq: 2, agentId: 'b', group: 'g1' }),
      ended({ seq: 3, agentId: 'a', held: true }),
      ended({ seq: 4, agentId: 'b' }),
    ]

    expect(fleetReleasesOf(events).get('a')?.at).toBe('2026-10-22T10:00:04.000Z')
  })
})

describe('withFleetReleases', () => {
  it('moves a released held ending to just before its release', () => {
    const events = [
      spawned({ seq: 1, agentId: 'a', group: 'g1' }),
      spawned({ seq: 2, agentId: 'b', group: 'g1' }),
      ended({ seq: 3, agentId: 'a', held: true }),
      restarted({ seq: 4, agentId: 'b' }),
      ended({ seq: 5, agentId: 'b' }),
      ended({ seq: 6, agentId: 'b' }),
    ]

    expect(withFleetReleases(events).map((event) => event.seq)).toEqual([1, 2, 4, 3, 5, 6])
  })

  it('leaves an unreleased held ending where it is', () => {
    const events = [
      spawned({ seq: 1, agentId: 'a', group: 'g1' }),
      ended({ seq: 2, agentId: 'a', held: true }),
    ]

    expect(withFleetReleases(events).map((event) => event.seq)).toEqual([1, 2])
  })
})
