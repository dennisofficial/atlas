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

const decisionAt = (number: number) => ({
  question: `question ${number}`,
  options: ['yes', 'no'],
  recommended: 'yes',
  why: 'why',
  askedBy: null,
  askedAt: new Date(Date.parse(T0) - (100 - number) * 1000).toISOString(),
  answer: null,
})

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
      projectId?: string
    }) => {
      const projectId = args.projectId ?? PROJECT
      await harness.plane.backlog.add({
        userId: USER,
        projectId,
        by: { kind: EBacklogActor.Operator },
        draft: { title: 'first', routineId: null, problem: 'p', evidence: '' },
      })
      await harness.store.transact(async (tx) => {
        const first = await tx.readBacklogItem({ projectId, number: 1 })
        if (first === undefined) throw new Error('no item to copy')
        const from = await tx.nextBacklogNumber(projectId)
        for (let number = from; number < from + args.count; number += 1) {
          const asked = args.state === EBacklogState.NeedsDecision
          await tx.insertBacklogItem({
            ...first,
            number,
            position: number,
            title: `${args.state} ${number}`,
            state: args.state,
            closedAt: args.closedAt,
            decision: asked ? decisionAt(number) : null,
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

    it('lists the oldest open decisions up to a limit, and says how many there are', async () => {
      await turnOn(harness, { jobs: [] })
      await seedItems({ count: 55, state: EBacklogState.NeedsDecision, closedAt: null })

      const listed = await harness.plane.factory.overview({ userId: USER, since: T0 })

      expect(listed.decisionsTotal).toBe(55)
      expect(listed.projects[0]?.decisions).toBe(55)
      expect(listed.decisions.map((item) => item.number)).toEqual(
        Array.from({ length: 50 }, (_, index) => index + 2),
      )
      expect(listed.decisions[0]).toMatchObject({ projectName: 'Acme' })
    })

    it('reads no work of a project without a factory', async () => {
      await turnOn(harness, { jobs: [] })
      await params.seedProject({ projectId: 'project-2', name: 'Bare' })
      const other = { count: 2, projectId: 'project-2', closedAt: T0 }
      await seedItems({ ...other, state: EBacklogState.Shipped })

      const listed = await harness.plane.factory.overview({ userId: USER, since: T0 })

      expect(listed.projects.map((entry) => [entry.projectName, entry.factory])).toEqual([
        ['Acme', { enabled: true }],
        ['Bare', null],
      ])
      expect(listed.projects[1]).toMatchObject({
        shipped: 0,
        inReview: 0,
        decisions: 0,
        nextRunAt: null,
        failedJobs: [],
      })
    })
  })
}
