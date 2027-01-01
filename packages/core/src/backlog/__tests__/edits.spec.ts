import { describe, expect, it } from 'bun:test'

import {
  type BacklogFields,
  EBacklogChange,
  EBacklogEntryKind,
  EBacklogRefusal,
  EBacklogState,
} from '..'
import { heldBy, itemOf, OPERATOR, sessionActor, step, stepped, T1 } from './support'

const edit = (fields: BacklogFields) => ({ type: EBacklogChange.Edit as const, fields })

describe('editing an item', () => {
  it('records which fields changed', () => {
    const { item, entries } = stepped({
      item: heldBy('a'),
      change: edit({ title: 'New title', routineId: 'routine-1' }),
      by: sessionActor('b'),
    })
    expect(item).toMatchObject({ title: 'New title', routineId: 'routine-1', sessionId: 'a' })
    expect(entries).toMatchObject([{ kind: EBacklogEntryKind.Edited, note: 'title, routine' }])
  })

  it('takes an item away from its routine with null, and records nothing for the same text', () => {
    const owned = itemOf({ routineId: 'routine-1' })
    expect(stepped({ item: owned, change: edit({ routineId: null }) }).item.routineId).toBeNull()
    expect(step({ item: owned, change: edit({ title: owned.title }) })).toEqual({
      ok: true,
      item: owned,
      entries: [],
    })
  })
})

describe('closing an item', () => {
  it('drops with a reason and reopens', () => {
    const dropped = stepped({
      item: heldBy('a', { area: ['apps/web'] }),
      change: { type: EBacklogChange.Drop, reason: 'by design' },
      by: sessionActor('a'),
    }).item
    expect(dropped).toMatchObject({
      state: EBacklogState.Dropped,
      reason: 'by design',
      sessionId: null,
      area: [],
      closedAt: T1,
    })
    const reopened = stepped({ item: dropped, change: { type: EBacklogChange.Reopen } }).item
    expect(reopened).toMatchObject({ state: EBacklogState.Found, reason: null, closedAt: null })
    expect(step({ item: reopened, change: { type: EBacklogChange.Reopen } })).toMatchObject({
      refusal: { kind: EBacklogRefusal.NotClosed },
    })
  })

  it('keeps the commit and the files behind a drop until the item is reopened', () => {
    const basis = { commit: 'c4fe593f9', files: ['apps/web/src/theme.ts'] }
    const drop = { type: EBacklogChange.Drop as const, reason: 'by design' }
    const dropped = stepped({ item: itemOf(), change: { ...drop, basis } }).item
    expect(dropped.basis).toEqual(basis)
    expect(step({ item: dropped, change: drop })).toMatchObject({ item: dropped, entries: [] })
    const looked = { ...basis, commit: 'a9aaeb47e' }
    expect(stepped({ item: dropped, change: { ...drop, basis: looked } }).item.basis).toEqual(
      looked,
    )
    expect(
      stepped({ item: dropped, change: { type: EBacklogChange.Reopen } }).item.basis,
    ).toBeNull()
  })

  it('does not take over files that an older drop left on an open item', () => {
    const left = itemOf({ basis: { commit: 'c4fe593f9', files: ['apps/web/src/theme.ts'] } })
    const change = { type: EBacklogChange.Drop as const, reason: 'another reason' }
    expect(stepped({ item: left, change }).item.basis).toBeNull()
  })

  it('ships without a pull request', () => {
    const { item } = stepped({
      item: heldBy('a'),
      change: { type: EBacklogChange.Ship, note: 'fixed in the dashboard' },
      by: sessionActor('a'),
    })
    expect(item).toMatchObject({ state: EBacklogState.Shipped, sessionId: null, closedAt: T1 })
  })

  it('keeps another session from closing a held item', () => {
    const by = sessionActor('b')
    for (const change of [
      { type: EBacklogChange.Drop as const, reason: 'no' },
      { type: EBacklogChange.Ship as const },
    ]) {
      expect(step({ item: heldBy('a'), change, by })).toMatchObject({
        refusal: { kind: EBacklogRefusal.Held },
      })
      expect(step({ item: heldBy('a'), change, by: OPERATOR }).ok).toBe(true)
    }
  })
})
