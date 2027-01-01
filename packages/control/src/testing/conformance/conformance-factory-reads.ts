import { beforeEach, describe, expect, it } from 'bun:test'
import { EBacklogActor, EBacklogState } from '@dltech/atlas-core'

import {
  type FactoryConformanceParams,
  type FactoryHarness,
  factoryHarnessOf,
  turnOn,
} from './conformance-factory'
import { PROJECT, T0, USER } from './support'

const SCOPE = { userId: USER, projectId: PROJECT }
const LONG_AGO = '2026-10-01T00:00:00.000Z'

export function describeControlPlaneFactoryReads(params: FactoryConformanceParams): void {
  describe(`ControlPlane factory reads (${params.name})`, () => {
    let harness: FactoryHarness

    beforeEach(async () => {
      harness = await factoryHarnessOf(params)
    })

    const seedItems = async (args: {
      count: number
      state: EBacklogState
      closedAt: string | null
    }) => {
      await harness.plane.backlog.add({
        ...SCOPE,
        by: { kind: EBacklogActor.Operator },
        draft: { title: 'first', routineId: null, problem: 'p', evidence: '' },
      })
      await harness.store.transact(async (tx) => {
        const first = await tx.readBacklogItem({ projectId: PROJECT, number: 1 })
        if (first === undefined) throw new Error('no item to copy')
        const from = await tx.nextBacklogNumber(PROJECT)
        for (let number = from; number < from + args.count; number += 1) {
          await tx.insertBacklogItem({
            ...first,
            number,
            position: number,
            title: `${args.state} ${number}`,
            state: args.state,
            closedAt: args.closedAt,
          })
        }
      })
    }

    it('counts everything that shipped since the date, and lists a part of it', async () => {
      await turnOn(harness, { jobs: [] })
      await seedItems({ count: 3, state: EBacklogState.Shipped, closedAt: LONG_AGO })
      await seedItems({ count: 205, state: EBacklogState.Shipped, closedAt: T0 })

      const view = await harness.plane.factory.read({ ...SCOPE, since: T0 })
      const listed = await harness.plane.factory.overview({ userId: USER, since: T0 })

      expect(listed.projects[0]?.shipped).toBe(205)
      expect(view.shippedTotal).toBe(205)
      expect(view.shipped).toHaveLength(200)
      expect(view.shipped.every((item) => item.closedAt === T0)).toBe(true)
    })
  })
}
