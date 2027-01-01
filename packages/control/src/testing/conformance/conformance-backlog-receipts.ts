import { beforeEach, describe, expect, it } from 'bun:test'
import { EBacklogRefusal } from '@dltech/atlas-core'

import { backlogHelpers, SCOPE, sessionActor } from './backlog-support'
import type { ConformanceParams } from './conformance'
import { makeHarness, PROJECT, type Harness } from './support'

const draft = { title: 'first', routineId: null, problem: 'it is wrong', evidence: '' }

export function describeControlPlaneBacklogReceipts(params: ConformanceParams): void {
  describe(`ControlPlane backlog receipts (${params.name})`, () => {
    let plane: Harness['plane']
    let backlog: ReturnType<typeof backlogHelpers>

    beforeEach(async () => {
      await params.reset()
      await params.seedProject({ projectId: PROJECT, name: 'Atlas' })
      plane = makeHarness(params.makeStore()).plane
      backlog = backlogHelpers(plane)
      await backlog.openSession('a')
      await backlog.openSession('b')
    })

    const addOnce = (stepKey: string) =>
      plane.backlog.add({
        ...SCOPE,
        draft,
        by: sessionActor('a'),
        receipt: { threadId: 'a-thread', stepKey },
      })

    it('adds one item for a retried call, also when both calls run at once', async () => {
      const first = await addOnce('call-1.1')
      expect(await addOnce('call-1.1')).toEqual(first)
      const [left, right] = await Promise.all([addOnce('call-2.1'), addOnce('call-2.1')])
      expect(left).toEqual(right)
      expect((await plane.backlog.list(SCOPE)).total).toBe(2)
    })

    it('repeats the first answer to a claim, also after the holder let go', async () => {
      await addOnce('call-1.1')
      await backlog.claim(1, 'a')
      const claim = () =>
        plane.backlog.claim({
          ...SCOPE,
          number: 1,
          sessionId: 'b',
          by: sessionActor('b'),
          receipt: { threadId: 'b-thread', stepKey: 'call-1.1' },
        })
      const refused = await claim()
      expect(refused).toMatchObject({ ok: false, refusal: EBacklogRefusal.Held })
      await plane.setSessionArchived({ sessionId: 'a', archivedAt: '2026-11-02T13:00:00.000Z' })
      expect(await claim()).toEqual(refused)
      expect((await backlog.read(1)).item.sessionId).toBeNull()
    })
  })
}
