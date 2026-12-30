import { beforeEach, describe, expect, it } from 'bun:test'
import type { RecordEventBody } from '@dltech/atlas-core'

import type { ConformanceParams } from './conformance'
import { appendBodies, makeHarness, said, seedGranted, THREAD, T0, type Harness } from './support'

export function describeControlPlaneBoundedReads(
  params: Pick<ConformanceParams, 'name' | 'makeStore' | 'reset'>,
): void {
  describe(`ControlPlane reads through a seq (${params.name})`, () => {
    let harness: Harness
    let epoch: number

    beforeEach(async () => {
      await params.reset()
      harness = makeHarness(params.makeStore())
      epoch = await seedGranted(harness)
    })

    const pagesThrough = async (args: {
      afterSeq: number
      throughSeq: number
      limit: number
      maxBytes?: number | undefined
    }): Promise<{ seqs: number[]; reads: number }> => {
      const seqs: number[] = []
      let afterSeq = args.afterSeq
      let reads = 0
      for (let guard = 0; guard < 20; guard += 1) {
        reads += 1
        const page = await harness.plane.readEvents({
          threadId: THREAD,
          afterSeq,
          limit: args.limit,
          visible: true,
          throughSeq: args.throughSeq,
          maxBytes: args.maxBytes,
        })
        seqs.push(...page.events.map((event) => event.seq))
        if (page.next === undefined) break
        afterSeq = page.next
      }
      return { seqs, reads }
    }

    it('returns nothing past the through seq and ends there', async () => {
      await appendBodies({
        harness,
        epoch,
        bodies: Array.from({ length: 8 }, (_, index) => said(`m${index}`)),
      })

      for (const maxBytes of [undefined, 1, 1_000_000]) {
        expect(await pagesThrough({ afterSeq: 2, throughSeq: 5, limit: 2, maxBytes })).toEqual({
          seqs: [3, 4, 5],
          reads: maxBytes === 1 ? 3 : 2,
        })
        expect(await pagesThrough({ afterSeq: 0, throughSeq: 4, limit: 4, maxBytes })).toEqual({
          seqs: [1, 2, 3, 4],
          reads: maxBytes === 1 ? 4 : 1,
        })
      }
    })

    it('stops at the head when the through seq lies past it', async () => {
      await appendBodies({ harness, epoch, bodies: [said('one'), said('two')] })

      expect(await pagesThrough({ afterSeq: 0, throughSeq: 50, limit: 10 })).toEqual({
        seqs: [1, 2],
        reads: 1,
      })
      expect(await pagesThrough({ afterSeq: 2, throughSeq: 50, limit: 10 })).toEqual({
        seqs: [],
        reads: 1,
      })
    })

    it('does not extend a commit past the through seq', async () => {
      const posted: RecordEventBody = {
        type: 'input-posted',
        inboxId: 1,
        kind: 'message',
        postedAt: T0,
        text: 'a',
      }
      await appendBodies({ harness, epoch, bodies: [said('one'), posted, said('commit')] })

      const page = await harness.plane.readEvents({
        threadId: THREAD,
        afterSeq: 0,
        limit: 100,
        visible: false,
        throughSeq: 2,
      })

      expect(page.events.map((event) => event.seq)).toEqual([1, 2])
      expect(page.next).toBeUndefined()
    })

    it('leaves out the excluded event types, with or without a byte bound', async () => {
      const fact: RecordEventBody = { type: 'fact-recorded', key: 'k', kind: 'note' }
      const { events } = await appendBodies({
        harness,
        epoch,
        bodies: [said('first'), fact, said('second'), fact, said('third')],
      })
      const kept = events.filter((event) => event.type !== 'fact-recorded')
      for (const maxBytes of [undefined, 1_000_000, 1]) {
        const paged: number[] = []
        let afterSeq = 0
        for (let guard = 0; guard < events.length + 1; guard += 1) {
          const page = await harness.plane.readEvents({
            threadId: THREAD,
            afterSeq,
            limit: 2,
            visible: true,
            excludeTypes: ['fact-recorded'],
            maxBytes,
          })
          paged.push(...page.events.map((event) => event.seq))
          if (page.next === undefined) break
          afterSeq = page.next
        }
        expect(paged).toEqual(kept.map((event) => event.seq))
      }
    })
  })
}
