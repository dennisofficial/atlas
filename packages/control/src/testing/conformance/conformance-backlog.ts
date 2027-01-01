import { beforeEach, describe, expect, it } from 'bun:test'
import { EBacklogChange, EBacklogEnd, EBacklogEntryKind, EBacklogState } from '@dltech/atlas-core'

import { BacklogInvalidError, BacklogItemNotFoundError, BacklogNotFoundError } from '../../errors'
import type { ConformanceParams } from './conformance'
import { backlogHelpers, backlogRoutine, OPERATOR, SCOPE } from './backlog-support'
import { makeHarness, PROJECT, type Harness } from './support'

export function describeControlPlaneBacklog(params: ConformanceParams): void {
  describe(`ControlPlane backlog (${params.name})`, () => {
    let plane: Harness['plane']
    let backlog: ReturnType<typeof backlogHelpers>

    beforeEach(async () => {
      await params.reset()
      await params.seedProject({ projectId: PROJECT, name: 'Atlas' })
      plane = makeHarness(params.makeStore()).plane
      backlog = backlogHelpers(plane)
    })

    it('numbers items and keeps them in rank order', async () => {
      const first = await backlog.add('first')
      await backlog.add('second')
      await backlog.add('urgent', { place: EBacklogEnd.Top })
      await backlog.add('between', { place: { after: 1 } })
      expect(first).toMatchObject({ number: 1, state: EBacklogState.Found, holderTitle: null })
      expect(await backlog.titles()).toEqual(['urgent', 'first', 'between', 'second'])
    })

    it('moves an item, and keeps the order when a gap is used up', async () => {
      for (const title of ['a', 'b', 'c']) await backlog.add(title)
      for (let round = 0; round < 40; round += 1) {
        const number = round % 2 === 0 ? 3 : 2
        await plane.backlog.change({
          ...SCOPE,
          by: OPERATOR,
          number,
          changes: [],
          place: { after: 1 },
        })
        expect(await backlog.titles()).toEqual(number === 3 ? ['a', 'c', 'b'] : ['a', 'b', 'c'])
      }
    })

    it('keeps a long report and what a drop depends on, and finds an item by its report', async () => {
      const report = `Every caller:\n${'apps/web/src/theme.ts\n'.repeat(2_000)}`
      const basis = { commit: 'c4fe593f9', files: ['apps/web/src/theme.ts'] }
      await backlog.add('first')
      await backlog.add('other')
      await plane.backlog.change({
        ...SCOPE,
        by: OPERATOR,
        number: 1,
        changes: [
          { type: EBacklogChange.Edit, fields: { report } },
          { type: EBacklogChange.Drop, reason: 'by design', basis },
        ],
      })
      expect((await backlog.read(1)).item).toMatchObject({ report, basis })
      const found = await plane.backlog.list({
        ...SCOPE,
        states: [EBacklogState.Found, EBacklogState.Dropped],
        query: 'every caller',
      })
      expect(found.items.map((item) => item.number)).toEqual([1])
      expect(found.items[0]).toMatchObject({ basis })
      expect(found.items[0]).not.toHaveProperty('report')
    })

    it('keeps the items of a routine apart, and names the routine', async () => {
      await plane.createRoutine(backlogRoutine('sweep'))
      await backlog.add('owned', { routineId: 'sweep' })
      await backlog.add('free')
      const owned = await plane.backlog.list({ ...SCOPE, routineId: 'sweep' })
      expect(owned.items).toMatchObject([{ title: 'owned', routineName: 'Routine sweep' }])
      const free = await plane.backlog.list({ ...SCOPE, routineId: null })
      expect(free.items.map((item) => item.title)).toEqual(['free'])
      const heard = await params.backlogChanges(PROJECT)
      await plane.deleteRoutine({ routineId: 'sweep', userId: 'user-2' })
      expect(await params.backlogChanges(PROJECT)).toBe(heard)
      await plane.deleteRoutine({ routineId: 'sweep', userId: SCOPE.userId })
      expect(await params.backlogChanges(PROJECT)).toBe(heard + 1)
      expect((await backlog.read(1)).item).toMatchObject({ routineId: null, routineName: null })
      const unowned = await plane.backlog.list({ ...SCOPE, routineId: null })
      expect(unowned.items.map((item) => item.title)).toEqual(['owned', 'free'])
    })

    it('finds a dropped item by words of its text, with the reason', async () => {
      await backlog.add('Flatten the searcher', { evidence: 'grep-search.ts:12' })
      await backlog.add('Another thing')
      await backlog.change(1, { type: EBacklogChange.Drop, reason: 'a test seam, 100% needed' })
      expect(await backlog.titles()).toEqual(['Another thing'])
      const states = Object.values(EBacklogState)
      const search = async (query: string) =>
        (await plane.backlog.list({ ...SCOPE, states, query })).items.map((item) => item.number)
      expect(await search('SEARCHER grep-search')).toEqual([1])
      expect(await search('100% seam')).toEqual([1])
      expect(await search('searcher missing')).toEqual([])
      const dropped = await plane.backlog.list({ ...SCOPE, states: [EBacklogState.Dropped] })
      expect(dropped.items).toMatchObject([{ number: 1, reason: 'a test seam, 100% needed' }])
    })

    it('reports the whole count when a page is cut, and the last closed item first', async () => {
      for (const title of ['a', 'b', 'c']) await backlog.add(title)
      const page = await plane.backlog.list({ ...SCOPE, limit: 2 })
      expect(page).toMatchObject({ total: 3, items: [{ title: 'a' }, { title: 'b' }] })
      for (const number of [1, 3]) await backlog.change(number, { type: EBacklogChange.Ship })
      const closed = await plane.backlog.list({ ...SCOPE, states: [EBacklogState.Shipped] })
      expect(closed.items.map((item) => item.number)).toEqual([3, 1])
    })

    it('keeps the history of a change, and writes nothing when one of them is refused', async () => {
      await backlog.add('first')
      const refused = await plane.backlog.change({
        ...SCOPE,
        by: OPERATOR,
        number: 1,
        changes: [
          { type: EBacklogChange.Edit, fields: { title: 'renamed' } },
          { type: EBacklogChange.Reopen },
        ],
      })
      expect(refused).toMatchObject({ ok: false, item: { title: 'first' } })
      await backlog.change(1, { type: EBacklogChange.Edit, fields: { title: 'renamed' } })
      const { item, entries } = await backlog.read(1)
      expect(item.title).toBe('renamed')
      expect(entries.map((entry) => entry.kind)).toEqual([
        EBacklogEntryKind.Added,
        EBacklogEntryKind.Edited,
      ])
    })

    it('round-trips a question and its answer', async () => {
      await backlog.add('first')
      const question = {
        question: 'Delete it?',
        options: ['Yes', 'No'],
        recommended: 'Yes',
        why: 'nobody reads it',
      }
      await backlog.change(1, { type: EBacklogChange.Ask, question })
      expect((await backlog.read(1)).item).toMatchObject({
        state: EBacklogState.NeedsDecision,
        decision: { ...question, answer: null },
      })
      await backlog.change(1, {
        type: EBacklogChange.Answer,
        option: 'Yes',
        text: 'after the demo',
      })
      const { item, entries } = await backlog.read(1)
      expect(item).toMatchObject({
        state: EBacklogState.Found,
        decision: { answer: { option: 'Yes', text: 'after the demo' } },
      })
      expect(entries.at(-1)).toMatchObject({ kind: EBacklogEntryKind.Answered })
    })

    it('is closed to another user, and names what is missing', async () => {
      await backlog.add('first')
      const stranger = { ...SCOPE, userId: 'user-2' }
      await expect(plane.backlog.list(stranger)).rejects.toThrow(BacklogNotFoundError)
      await expect(plane.backlog.read({ ...stranger, number: 1 })).rejects.toThrow(
        BacklogNotFoundError,
      )
      await expect(backlog.change(9, { type: EBacklogChange.Ship })).rejects.toThrow(
        BacklogItemNotFoundError,
      )
      await expect(backlog.add('lost', { routineId: 'nope' })).rejects.toThrow(BacklogInvalidError)
      await expect(backlog.add('lost', { place: { before: 9 } })).rejects.toThrow(
        BacklogInvalidError,
      )
    })
  })
}
