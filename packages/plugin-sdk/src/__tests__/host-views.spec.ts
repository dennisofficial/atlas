import {
  firedLatchLevelIn,
  firedLatchLevelOf,
  LATCH_VIEW,
  latchFactOf,
  latestResourceIn,
  latestResourceOf,
  repeatsAnnouncedIn,
  repeatsLatestOf,
  RESOURCES_VIEW,
  type LatchViewState,
  type ResourcesViewState,
} from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { hostViewsOf } from '../host-views'
import type { PodResource } from '../resources'
import { foldedViewOf, listedByContext, viewLogOf } from '../testing'

const RESOURCES = ['skills', 'mcp-tools', 'memory-index']

const loaded = (resource: string, round: number) => ({
  type: 'resource-loaded',
  resource,
  fingerprint: `${resource}:${round}`,
  value: { round, resource },
})

const offered = (round: number) => ({
  type: 'context-loaded',
  slot: 'mcp-instructions',
  key: `server-${round % 3}`,
  content: `instructions ${round % 4}`,
})

const resourcePool = [1, 2, 3, 4].flatMap((round) => [
  ...RESOURCES.map((resource) => loaded(resource, round)),
  offered(round),
])

const announcing: PodResource<unknown> = {
  name: 'announcing',
  schema: { parse: (value: unknown) => value } as never,
  announces: ['context-loaded'],
  load: async () => undefined,
}

const views = hostViewsOf({ hostViews: [], resources: [announcing] })

describe('the resources view', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`reads the latest loaded resource as the plugin context log does, seed ${seed}`, () => {
      const log = viewLogOf({ seed, length: 120, pool: resourcePool, edits: true })
      const state = foldedViewOf<ResourcesViewState>({ views, log, name: RESOURCES_VIEW })
      const listed = listedByContext(log)
      for (const resource of RESOURCES) {
        const old = latestResourceOf({ events: listed, resource })
        const seen = latestResourceIn({ state, resource })
        expect(seen?.fingerprint).toBe(old?.fingerprint)
        expect(seen?.value).toEqual(old?.value)
      }
    })

    it(`answers whether an announcement repeats the latest of its type, seed ${seed}`, () => {
      const log = viewLogOf({ seed, length: 120, pool: resourcePool, edits: true })
      const state = foldedViewOf<ResourcesViewState>({ views, log, name: RESOURCES_VIEW })
      const listed = listedByContext(log)
      for (const round of [1, 2, 3, 4]) {
        const draft = offered(round)
        expect(repeatsAnnouncedIn({ state, draft })).toBe(
          repeatsLatestOf({ events: listed, draft }),
        )
      }
    })
  }

  it('keeps the identity of the event that loaded the latest value', () => {
    const log = viewLogOf({ seed: 9, length: 60, pool: resourcePool })
    const state = foldedViewOf<ResourcesViewState>({ views, log, name: RESOURCES_VIEW })
    const latest = log.findLast((event) => event.type === 'resource-loaded')
    if (latest?.type !== 'resource-loaded') throw new Error('the log holds no resource-loaded')
    const seen = latestResourceIn({ state, resource: latest.resource })
    expect(seen?.id).toBe(latest.id)
    expect(seen?.threadId).toBe(latest.threadId)
  })
})

const latchPool = ['a', 'b', 'c'].flatMap((name) =>
  [0, 1, 2, 3].map((level) => latchFactOf({ name, level })),
)

describe('the latch view', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`reads the fired level as the plugin context log does, seed ${seed}`, () => {
      const log = viewLogOf({ seed, length: 120, pool: latchPool, edits: true })
      const state = foldedViewOf<LatchViewState>({ views, log, name: LATCH_VIEW })
      const listed = listedByContext(log)
      for (const name of ['a', 'b', 'c', 'never']) {
        expect(firedLatchLevelIn({ state, name })).toBe(firedLatchLevelOf({ events: listed, name }))
      }
    })
  }
})
