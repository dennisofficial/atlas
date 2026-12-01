import { describe, expect, it } from 'bun:test'

import {
  activeFailureOfFold,
  initial,
  step,
  wakeFailureOfFold,
} from '../checkpoint/folds/f06-workspace'
import { chainEvents } from '../chain-events'
import type { RecordEventBody } from '../event'
import { ESandboxWakeOutcome } from '../sandbox-wake'
import { actionableInboxIds, activeFailure, wakeFailureOf } from '../workspace'
import { NOW, runId, threadId } from './support'

const log = (bodies: RecordEventBody[]) =>
  chainEvents({ threadId, runId, epoch: 1, at: NOW, bodies })

const folded = (bodies: RecordEventBody[]) =>
  log(bodies).reduce(
    (fold, event) => step(fold, { event, visible: false, surviving: true }),
    initial,
  )

const prepared: RecordEventBody = { type: 'workspace-prepared' }
const said: RecordEventBody = { type: 'user-said', text: 'hi' }
const wakeStarted: RecordEventBody = {
  type: 'sandbox-wake-started',
  wakeId: 'w1',
  provider: 'agent37',
}
const wakeEnded = (args: {
  outcome: ESandboxWakeOutcome
  inboxHead?: number
}): RecordEventBody => ({
  type: 'sandbox-wake-ended',
  wakeId: 'w1',
  outcome: args.outcome,
  durationMs: 1000,
  reason: 'no capacity',
  ...(args.inboxHead === undefined ? {} : { inboxHead: args.inboxHead }),
})
const wakeFailed = (inboxHead: number): RecordEventBody =>
  wakeEnded({ outcome: ESandboxWakeOutcome.Failed, inboxHead })

describe('wakeFailureOf', () => {
  it('holds the messages up to the head after the first failed wake', () => {
    const events = log([prepared, said, wakeStarted, wakeFailed(4)])
    expect(wakeFailureOf(events)).toMatchObject({ inboxHead: 4, reason: 'no capacity' })
    expect(activeFailure(events)).toMatchObject({ inboxHead: 4 })
  })

  it('holds the same head in the folded workspace state', () => {
    const bodies = [prepared, said, wakeStarted, wakeFailed(4)]
    expect(wakeFailureOfFold(folded(bodies))).toMatchObject({ inboxHead: 4 })
    expect(activeFailureOfFold(folded(bodies))).toMatchObject({ inboxHead: 4 })
  })

  it('lets a message newer than the head through', () => {
    const failure = wakeFailureOf(log([prepared, wakeFailed(4)]))
    const entries = [
      { inboxId: 3, kind: 'message' },
      { inboxId: 5, kind: 'message' },
    ]
    expect(actionableInboxIds({ entries, failure })).toEqual([5])
  })

  it('releases once a user-said follows the failure', () => {
    expect(wakeFailureOf(log([prepared, wakeFailed(4), said]))).toBeUndefined()
  })

  it('releases once a ready wake follows the failure', () => {
    const ready = wakeEnded({ outcome: ESandboxWakeOutcome.Ready })
    expect(wakeFailureOf(log([prepared, wakeFailed(4), wakeStarted, ready]))).toBeUndefined()
  })

  it('holds again when a later wake fails with a newer head', () => {
    expect(wakeFailureOf(log([prepared, wakeFailed(4), said, wakeFailed(9)]))?.inboxHead).toBe(9)
  })

  it('holds up to the highest head of the failed wakes in a row', () => {
    expect(wakeFailureOf(log([prepared, wakeFailed(4), wakeFailed(0)]))?.inboxHead).toBe(4)
  })

  it('keeps the earlier head when a later failed wake records none', () => {
    const unheaded = wakeEnded({ outcome: ESandboxWakeOutcome.Failed })
    expect(wakeFailureOf(log([prepared, wakeFailed(4), unheaded]))?.inboxHead).toBe(4)
  })

  it('ignores a failed wake that recorded no head', () => {
    expect(
      wakeFailureOf(log([prepared, wakeEnded({ outcome: ESandboxWakeOutcome.Failed })])),
    ).toBeUndefined()
  })
})
