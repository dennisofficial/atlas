import { describe, expect, it } from 'bun:test'

import type { StreamSessionRow } from '@dltech/atlas-protocol'

import { memorySyncKv, type SyncKv } from '../../../storage/sync-kv'
import type { WriterTimers } from '../../../storage/trailing-writer'
import { sessionRowsRegistryOf } from '../session-rows-registry'

const row = (title: string): StreamSessionRow => ({
  sessionId: 'ses_1',
  projectId: null,
  title,
  naming: false,
  mainThreadId: 'thr_1',
  createdAt: '2026-11-23T10:00:00.000Z',
  updatedAt: '2026-11-23T10:00:00.000Z',
  archivedAt: null,
  model: { ref: 'claude-opus-4', effort: 'high', fast: false },
})

const setup = () => {
  const base = memorySyncKv()
  const counts = { reads: 0, writes: 0 }
  const kv: SyncKv = {
    get: (key) => {
      counts.reads += 1
      return base.get(key)
    },
    set: (args) => {
      counts.writes += 1
      base.set(args)
    },
    clear: base.clear,
  }
  const scheduled = new Map<number, () => void>()
  let next = 0
  const timers: WriterTimers = {
    start: ({ run }) => {
      next += 1
      scheduled.set(next, run)
      return next
    },
    stop: (handle) => {
      scheduled.delete(handle as number)
    },
  }
  const fire = () => {
    for (const [handle, run] of [...scheduled]) {
      scheduled.delete(handle)
      run()
    }
  }
  const registry = sessionRowsRegistryOf({ kv: () => kv, timers })
  return { base, counts, registry, fire }
}

describe('sessionRowsRegistryOf', () => {
  it('has no store without a user', () => {
    expect(setup().registry.of(undefined)).toBeUndefined()
  })

  it('shares one store per user', () => {
    const { registry } = setup()
    expect(registry.of('u1')).toBe(registry.of('u1'))
    expect(registry.of('u1')).not.toBe(registry.of('u2'))
  })

  it('reads the stored list once per user however often it mounts', () => {
    const { registry, counts, base } = setup()
    base.set({ key: 'session-rows:u1', value: JSON.stringify([row('Stored')]) })
    const first = registry.of('u1')?.read()
    counts.reads = 0
    const second = registry.of('u1')?.read()
    expect(first?.[0]?.title).toBe('Stored')
    expect(second).toBe(first)
    expect(counts.reads).toBe(0)
  })

  it('serves the latest rows to a later mount before they are persisted', () => {
    const { registry, counts } = setup()
    registry.of('u1')?.write([row('Fresh')])
    expect(registry.of('u1')?.read()?.[0]?.title).toBe('Fresh')
    expect(counts.writes).toBe(0)
  })

  it('persists only the last of many feed changes per window', () => {
    const { registry, counts, fire, base } = setup()
    const warm = registry.of('u1')
    warm?.write([row('One')])
    warm?.write([row('Two')])
    warm?.write([row('Three')])
    fire()
    expect(counts.writes).toBe(1)
    expect(base.get('session-rows:u1')).toContain('Three')
  })

  it('flush persists the pending rows at once', () => {
    const { registry, counts, base } = setup()
    const warm = registry.of('u1')
    warm?.write([row('Last')])
    warm?.flush()
    expect(counts.writes).toBe(1)
    expect(base.get('session-rows:u1')).toContain('Last')
  })

  it('reset drops pending writes and held rows', () => {
    const { registry, counts, fire, base } = setup()
    registry.of('u1')?.write([row('Secret')])
    registry.reset()
    fire()
    expect(counts.writes).toBe(0)
    expect(base.get('session-rows:u1')).toBeNull()
    expect(registry.of('u1')?.read()).toBeUndefined()
  })
})
