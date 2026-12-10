import { describe, expect, it } from 'bun:test'
import { sweepPods } from '../pod-sweep'
import {
  actDirectly,
  FakeSandboxProvider,
  NOW,
  hoursAgo,
  listing,
  noPods,
  retiredListing,
  scope,
} from '../pod-sweep.fixture'

describe('sweepPods retired instances', () => {
  it('deletes a retired instance past its grace and counts it as deleted', async () => {
    const sandbox = new FakeSandboxProvider({
      retired: [
        retiredListing({
          instanceId: 'i-old',
          sandboxSessionId: 'ses-live',
          retiredAt: hoursAgo(7),
        }),
      ],
    })

    const summary = await sweepPods({
      scopes: [scope(sandbox)],
      pods: { live: new Set(['ses-live']), retirable: new Map() },
      fence: actDirectly,
      now: NOW,
      dryRun: false,
      log: () => undefined,
    })

    expect(sandbox.retiredDeleted).toEqual(['i-old'])
    expect(sandbox.retiredSlept).toEqual([])
    expect(summary).toMatchObject({ scanned: 1, deleted: 1, stopped: 0, kept: 0, failed: 0 })
  })

  it('counts a retired instance the provider reports as already gone as deleted', async () => {
    const sandbox = new FakeSandboxProvider({
      retired: [
        retiredListing({
          instanceId: 'i-gone',
          sandboxSessionId: 'ses-live',
          retiredAt: hoursAgo(7),
        }),
      ],
    })

    const summary = await sweepPods({
      scopes: [scope(sandbox)],
      pods: { live: new Set(['ses-live']), retirable: new Map() },
      fence: actDirectly,
      now: NOW,
      dryRun: false,
      log: () => undefined,
    })

    expect(summary.deleted).toBe(1)
  })

  it('sleeps a running retired instance past its grace and deletes it on a later pass', async () => {
    const sandbox = new FakeSandboxProvider({
      retired: [
        retiredListing({
          instanceId: 'i-running',
          sandboxSessionId: 'ses-live',
          running: true,
          retiredAt: hoursAgo(7),
        }),
      ],
    })

    const summary = await sweepPods({
      scopes: [scope(sandbox)],
      pods: { live: new Set(['ses-live']), retirable: new Map() },
      fence: actDirectly,
      now: NOW,
      dryRun: false,
      log: () => undefined,
    })

    expect(sandbox.retiredSlept).toEqual(['i-running'])
    expect(sandbox.retiredDeleted).toEqual([])
    expect(summary).toMatchObject({ stopped: 1, deleted: 0 })
  })

  it('keeps a retired instance inside the grace from its retire', async () => {
    const sandbox = new FakeSandboxProvider({
      retired: [
        retiredListing({
          instanceId: 'i-fresh',
          sandboxSessionId: 'ses-live',
          retiredAt: hoursAgo(1),
        }),
      ],
    })

    const summary = await sweepPods({
      scopes: [scope(sandbox)],
      pods: { live: new Set(['ses-live']), retirable: new Map() },
      fence: actDirectly,
      now: NOW,
      dryRun: false,
      log: () => undefined,
    })

    expect(sandbox.retiredDeleted).toEqual([])
    expect(sandbox.retiredSlept).toEqual([])
    expect(summary).toMatchObject({ deleted: 0, stopped: 0, kept: 1 })
  })

  it('keeps a retired instance whose session still links it, even past its grace', async () => {
    const sandbox = new FakeSandboxProvider({
      retired: [
        retiredListing({
          instanceId: 'i-linked',
          sandboxSessionId: 'ses-live',
          retiredAt: hoursAgo(7),
        }),
      ],
    })

    const summary = await sweepPods({
      scopes: [scope(sandbox)],
      pods: { live: new Set(['ses-live']), retirable: new Map() },
      fence: actDirectly,
      linkedInstanceIds: async ({ instanceIds }) => new Set(instanceIds),
      now: NOW,
      dryRun: false,
      log: () => undefined,
    })

    expect(sandbox.retiredDeleted).toEqual([])
    expect(sandbox.retiredSlept).toEqual([])
    expect(summary).toMatchObject({ deleted: 0, stopped: 0, kept: 1 })
  })

  it('sleeps and deletes a retired instance whose session no longer links it', async () => {
    const sandbox = new FakeSandboxProvider({
      retired: [
        retiredListing({
          instanceId: 'i-unlinked',
          sandboxSessionId: 'ses-live',
          retiredAt: hoursAgo(7),
        }),
      ],
    })

    const summary = await sweepPods({
      scopes: [scope(sandbox)],
      pods: { live: new Set(['ses-live']), retirable: new Map() },
      fence: actDirectly,
      linkedInstanceIds: async () => new Set(),
      now: NOW,
      dryRun: false,
      log: () => undefined,
    })

    expect(sandbox.retiredDeleted).toEqual(['i-unlinked'])
    expect(summary).toMatchObject({ deleted: 1 })
  })

  it('counts a retired delete that fails and still sweeps its pods', async () => {
    const sandbox = new FakeSandboxProvider({
      listings: [listing({ sandboxSessionId: 'ses-gone' })],
      retired: [
        retiredListing({
          instanceId: 'i-refusing',
          sandboxSessionId: 'ses-live',
          retiredAt: hoursAgo(7),
        }),
      ],
      failRetiredDelete: 'provider said no',
    })
    const lines: string[] = []

    const summary = await sweepPods({
      scopes: [scope(sandbox)],
      pods: noPods,
      fence: actDirectly,
      now: NOW,
      dryRun: false,
      log: (line) => lines.push(line),
    })

    expect(summary).toMatchObject({ deleted: 1, failed: 1 })
    expect(sandbox.deleted).toEqual(['ses-gone'])
    expect(
      lines.some((line) => line.includes('retired instance i-refusing: Error: provider said no')),
    ).toBe(true)
  })

  it('reports the retired plan on a dry run without touching it', async () => {
    const sandbox = new FakeSandboxProvider({
      retired: [
        retiredListing({
          instanceId: 'i-old',
          sandboxSessionId: 'ses-live',
          retiredAt: hoursAgo(7),
        }),
      ],
    })

    const summary = await sweepPods({
      scopes: [scope(sandbox)],
      pods: { live: new Set(['ses-live']), retirable: new Map() },
      fence: actDirectly,
      now: NOW,
      dryRun: true,
      log: () => undefined,
    })

    expect(sandbox.retiredDeleted).toEqual([])
    expect(summary).toMatchObject({ scanned: 1, deleted: 0, dryRun: true })
  })
})
