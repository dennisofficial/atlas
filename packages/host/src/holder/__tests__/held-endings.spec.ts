import { describe, expect, it } from 'bun:test'

import { EHeldAction } from '@dltech/atlas-core'

import { heldEndingIdsOf } from '../held-endings'
import {
  A,
  B,
  actionOf,
  endedDraft,
  entryOf,
  postedNotice,
  readOf,
  rowsOf,
} from './held-endings-rig'

describe('the held stamp on a pending ending', () => {
  it('names a staged ending stamped held while a child still runs', () => {
    const held = heldEndingIdsOf({
      entries: [entryOf({ inboxId: 1, event: endedDraft(A, true) })],
      recordEvents: [],
      childrenRunning: 1,
    })

    expect(held).toEqual(new Set([1]))
  })

  it('releases the stamp once no child runs', () => {
    const held = heldEndingIdsOf({
      entries: [entryOf({ inboxId: 1, event: endedDraft(A, true) })],
      recordEvents: [],
      childrenRunning: 0,
    })

    expect(held).toEqual(new Set())
  })

  it('names a logged pending notice stamped held', () => {
    const held = heldEndingIdsOf({
      entries: [],
      recordEvents: rowsOf([postedNotice({ inboxId: 7, event: endedDraft(A, true) })]),
      childrenRunning: 1,
    })

    expect(held).toEqual(new Set([7]))
  })

  it('ignores an ending that carries no stamp', () => {
    const held = heldEndingIdsOf({
      entries: [entryOf({ inboxId: 1, event: endedDraft(A) })],
      recordEvents: [],
      childrenRunning: 1,
    })

    expect(held).toEqual(new Set())
  })
})

describe('the idle snapshot over a held ending', () => {
  it('records the held ending while a child still runs, instead of waiting', async () => {
    const snapshot = await readOf({
      entries: [entryOf({ inboxId: 1, event: endedDraft(A, true) })],
      bodies: [],
      childrenRunning: 1,
    })

    expect(snapshot.action).toBe(EHeldAction.RecordHeldEndings)
    expect(snapshot.heldEndingIds).toEqual(new Set([1]))
  })

  it('names no held ending to record once the crew is idle', async () => {
    const snapshot = await readOf({
      entries: [entryOf({ inboxId: 1, event: endedDraft(A, true) })],
      bodies: [],
      childrenRunning: 0,
    })

    expect(snapshot.action).toBe(EHeldAction.StartTurn)
    expect(snapshot.heldEndingIds).toEqual(new Set())
  })

  it('does not start a turn for a held ending staged in the inbox while a child runs', async () => {
    const action = await actionOf({
      entries: [entryOf({ inboxId: 1, event: endedDraft(A, true) })],
      bodies: [],
      childrenRunning: 1,
    })

    expect(action).toBe(EHeldAction.RecordHeldEndings)
  })

  it('starts the turn once the crew is idle, so a held ending never strands the inbox', async () => {
    const action = await actionOf({
      entries: [entryOf({ inboxId: 1, event: endedDraft(A, true) })],
      bodies: [],
      childrenRunning: 0,
    })

    expect(action).toBe(EHeldAction.StartTurn)
  })

  it('records a held ending staged only as a logged notice while a child runs', async () => {
    const snapshot = await readOf({
      entries: [],
      bodies: [postedNotice({ inboxId: 7, event: endedDraft(A, true) })],
      childrenRunning: 1,
    })

    expect(snapshot.action).toBe(EHeldAction.RecordHeldEndings)
    expect(snapshot.heldEndingIds).toEqual(new Set([7]))
  })

  it('starts a turn for the ending a sibling posted unheld', async () => {
    const action = await actionOf({
      entries: [entryOf({ inboxId: 1, event: endedDraft(B) })],
      bodies: [],
      childrenRunning: 1,
    })

    expect(action).toBe(EHeldAction.StartTurn)
  })
})
