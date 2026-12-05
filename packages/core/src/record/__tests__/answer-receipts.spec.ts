import { describe, expect, it } from 'bun:test'

import { toCallId } from '../../events/ids'
import { answerReceiptScanOf } from '../answer-receipts'
import { chainEvents } from '../chain-events'
import type { RecordEventBody } from '../event'
import { EInputKind } from '../input-events'
import { retainedOf } from '../retention'
import { NOW, runId, threadId } from './support'

const log = (bodies: RecordEventBody[]) =>
  chainEvents({ threadId, runId, epoch: 1, at: NOW, bodies })

const parked = (callId: string): RecordEventBody[] => [
  { type: 'tool-called', callId: toCallId(callId), name: 'operator_input', ordinal: 0 },
  { type: 'tool-parked', callId: toCallId(callId), name: 'operator_input' },
]

const receipt = (args: { callId: string; inboxId: number }): RecordEventBody => ({
  type: 'input-posted',
  inboxId: args.inboxId,
  kind: EInputKind.OperatorAnswer,
  postedAt: NOW,
  callId: args.callId,
})

const resulted = (callId: string): RecordEventBody => ({
  type: 'tool-result',
  callId: toCallId(callId),
  name: 'operator_input',
})

const seqsOf = (bodies: RecordEventBody[], before: number): number[] =>
  retainedOf({ events: log(bodies), before }).map((event) => event.seq)

describe('answer receipt retention', () => {
  it('keeps the receipt of an open parked call below the boundary', () => {
    expect(seqsOf([...parked('c1'), receipt({ callId: 'c1', inboxId: 1 })], 9)).toEqual([1, 2, 3])
  })

  it('drops the receipt once the call has a result', () => {
    expect(
      seqsOf([...parked('c1'), receipt({ callId: 'c1', inboxId: 1 }), resulted('c1')], 9),
    ).toEqual([])
  })

  it('drops other posted inputs below the boundary', () => {
    expect(
      seqsOf(
        [
          ...parked('c1'),
          { type: 'input-posted', inboxId: 2, kind: EInputKind.Message, postedAt: NOW },
          { type: 'input-posted', inboxId: 3, kind: EInputKind.OperatorAnswer, postedAt: NOW },
        ],
        9,
      ),
    ).toEqual([1, 2])
  })
})

describe('answerReceiptScanOf', () => {
  it('scans from the earliest open park for the open calls', () => {
    const scan = answerReceiptScanOf(
      log([...parked('c1'), ...parked('c2'), resulted('c2'), ...parked('c3')]),
    )
    expect(scan).toEqual({ afterSeq: 2, callIds: new Set(['c1', 'c3']) })
  })

  it('has nothing to scan without an open park', () => {
    expect(answerReceiptScanOf(log([...parked('c1'), resulted('c1')]))).toBeUndefined()
  })
})
