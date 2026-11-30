import { describe, expect, it } from 'bun:test'

import { chainEvents } from '../chain-events'
import type { RecordEventBody } from '../event'
import { EInputKind } from '../input-events'
import { PENDING_INPUT_TYPES, pendingInputsOf } from '../pending-inputs'
import { ETurnCause } from '../turns'
import { NOW, runId, threadId } from './support'

const posted = (inboxId: number): RecordEventBody => ({
  type: 'input-posted',
  inboxId,
  kind: EInputKind.Message,
  postedAt: NOW,
  text: `message ${inboxId}`,
})

describe('PENDING_INPUT_TYPES', () => {
  it('folds a log read with only these types the same as the whole log', () => {
    const events = chainEvents({
      threadId,
      runId,
      epoch: 1,
      at: NOW,
      bodies: [
        posted(1),
        { type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input },
        { type: 'user-said', text: 'first', inboxId: 1 },
        posted(2),
        posted(3),
        { type: 'input-withdrawn', inboxId: 2 },
        posted(4),
        { type: 'input-refused', inboxId: 5, reason: 'already-sent', targetInboxId: 4 },
        posted(6),
        { type: 'input-consumed', inboxId: 6 },
      ],
    })
    const types: readonly string[] = PENDING_INPUT_TYPES

    const narrowed = pendingInputsOf(events.filter((event) => types.includes(event.type)))

    expect(narrowed).toEqual(pendingInputsOf(events))
    expect(narrowed.pending.map((entry) => entry.inboxId)).toEqual([3])
  })
})
