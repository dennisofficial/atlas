import { describe, expect, it } from 'bun:test'

import { chainEvents } from '../chain-events'
import { logPendingInputIdsOf } from '../checkpoint/oracles'
import type { RecordEventBody, RecordEvent } from '../event'
import { EInputConsumed } from '../event'
import { EInputKind } from '../input-events'
import { pendingInputIdsOf, pendingInputsOf } from '../pending-inputs'
import { NOW, runId, threadId } from './support'

const log = (bodies: readonly RecordEventBody[]): RecordEvent[] =>
  chainEvents({ threadId, runId, epoch: 3, at: NOW, bodies })

const answerPosted: RecordEventBody = {
  type: 'input-posted',
  inboxId: 7,
  kind: EInputKind.OperatorAnswer,
  postedAt: NOW,
  callId: 'call_1',
}

describe('a recorded operator answer that is not delivered yet', () => {
  it('counts as waiting input, so the holder neither idles out nor forgets it', () => {
    const events = log([answerPosted])
    expect(pendingInputIdsOf(pendingInputsOf(events))).toEqual([7])
    expect(logPendingInputIdsOf(events)).toEqual([7])
  })

  it('stops counting once the answer is delivered', () => {
    const events = log([
      answerPosted,
      { type: 'input-consumed', inboxId: 7, consumed: EInputConsumed.Discarded },
    ])
    expect(logPendingInputIdsOf(events)).toEqual([])
  })
})
