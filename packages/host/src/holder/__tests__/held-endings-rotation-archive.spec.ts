import { describe, expect, it } from 'bun:test'

import { EHeldAction } from '@dltech/atlas-core'

import { A, actionOf, archiveStopOf, entryOf, reportedDraft } from './held-endings-rig'

describe('a pending rotation over the last sub-agent output', () => {
  it('waits instead of draining the report before the rotation lands', async () => {
    const action = await actionOf({
      entries: [entryOf({ inboxId: 1, event: reportedDraft(A) })],
      bodies: [],
      childrenRunning: 1,
      runningAgents: [String(A)],
      rotationPending: true,
    })

    expect(action).toBe(EHeldAction.Wait)
  })

  it('starts the turn for the report once no rotation is pending', async () => {
    const action = await actionOf({
      entries: [entryOf({ inboxId: 1, event: reportedDraft(A) })],
      bodies: [],
      childrenRunning: 0,
      rotationPending: false,
    })

    expect(action).toBe(EHeldAction.StartTurn)
  })
})

describe('an archive stop in the inbox', () => {
  it('releases the archived session when the turn is idle', async () => {
    const action = await actionOf({
      entries: [archiveStopOf(1)],
      bodies: [],
      childrenRunning: 0,
    })

    expect(action).toBe(EHeldAction.ReleaseArchived)
  })

  it('beats a pending message, so the archived session never starts a turn', async () => {
    const action = await actionOf({
      entries: [archiveStopOf(1), entryOf({ inboxId: 2, event: reportedDraft(A) })],
      bodies: [],
      childrenRunning: 0,
    })

    expect(action).toBe(EHeldAction.ReleaseArchived)
  })
})
