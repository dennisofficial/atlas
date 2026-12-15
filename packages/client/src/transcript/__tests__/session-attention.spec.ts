import { describe, expect, it } from 'bun:test'

import {
  ERunFailureKind,
  ERunRemedy,
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  chainEvents,
  toRunId,
  toThreadId,
  type RecordEventBody,
  type RunFailure,
} from '@dltech/atlas-core'

import { BUSY_REASON } from '../run-attention'
import { runFailureViewOf, sessionAttentionOf } from '../session-attention'

const eventsOf = (bodies: readonly RecordEventBody[]) =>
  chainEvents({
    threadId: toThreadId('thread-1'),
    runId: toRunId('run-1'),
    epoch: 1,
    at: '2026-11-12T10:00:00.000Z',
    from: undefined,
    bodies,
  })

const extraUsage: RunFailure = {
  kind: ERunFailureKind.Other,
  message:
    'AI_APICallError: Third-party apps now draw from your extra usage, not your plan limits.',
  statusCode: 400,
  providerId: 'anthropic',
  modelId: 'claude-opus-5-5',
  accountId: 'acc_personal',
}

const quota: RunFailure = { ...extraUsage, kind: ERunFailureKind.Quota, message: 'no credits' }

const accountLabelOf = (accountId: string): string | undefined =>
  accountId === 'acc_personal' ? 'dennislysenko@hotmail.com' : undefined

const attentionOf = (failure: RunFailure, working = false) => {
  const attention = sessionAttentionOf({
    events: eventsOf([
      { type: 'user-said', text: 'go' },
      { type: 'run-failed', failure },
    ]),
    working,
  })
  if (attention === null) throw new Error('expected attention')
  return attention
}

describe('sessionAttentionOf', () => {
  it('keeps the durable failure of the latest run', () => {
    const attention = attentionOf(extraUsage)

    expect(attention.failure).toEqual(extraUsage)
    expect(attention.failureSeq).toBe(2)
    expect(attention.remedies).toEqual([{ remedy: ERunRemedy.Retry, enabled: true }])
  })

  it('disables retry while a run is in flight', () => {
    const attention = attentionOf(extraUsage, true)

    expect(attention.remedies).toEqual([{ remedy: ERunRemedy.Retry, enabled: false }])
    expect(attention.busyReason).toBe(BUSY_REASON)
  })

  it('disables compact while a run is in flight', () => {
    const overflow = { ...extraUsage, kind: ERunFailureKind.ContextOverflow }
    const attention = attentionOf(overflow, true)

    expect(attention.remedies).toContainEqual({ remedy: ERunRemedy.Compact, enabled: false })
  })

  it('forgets a failure a later message superseded', () => {
    const attention = sessionAttentionOf({
      events: eventsOf([
        { type: 'run-failed', failure: extraUsage },
        { type: 'user-said', text: 'again' },
      ]),
      working: false,
    })

    expect(attention).toBeNull()
  })

  it('clears the previous failure as soon as a new turn starts, before any speech', () => {
    const attention = sessionAttentionOf({
      events: eventsOf([
        { type: 'user-said', text: 'go' },
        { type: 'run-failed', failure: extraUsage },
        {
          type: 'turn-ended',
          turnId: 'turn-1',
          outcome: ETurnOutcome.Failed,
          by: ETurnEndedBy.Agent,
        },
        { type: 'turn-started', turnId: 'turn-2', cause: ETurnCause.Input },
      ]),
      working: false,
    })

    expect(attention).toBeNull()
  })

  it('keeps a failure the newest turn start did not supersede', () => {
    const attention = sessionAttentionOf({
      events: eventsOf([
        { type: 'user-said', text: 'go' },
        { type: 'run-failed', failure: extraUsage },
        { type: 'turn-started', turnId: 'turn-2', cause: ETurnCause.Input },
        { type: 'run-failed', failure: quota },
      ]),
      working: false,
    })

    expect(attention?.failure).toEqual(quota)
    expect(attention?.failureSeq).toBe(4)
  })

  it('has nothing to say without a failure', () => {
    expect(
      sessionAttentionOf({ events: eventsOf([{ type: 'user-said', text: 'go' }]), working: false }),
    ).toBeNull()
  })

  it('keeps a failure the visible tail no longer holds', () => {
    const retained = eventsOf([
      { type: 'user-said', text: 'go' },
      { type: 'run-failed', failure: extraUsage },
    ])

    expect(sessionAttentionOf({ events: retained.slice(0, 1), working: false })).toBeNull()
    expect(sessionAttentionOf({ events: retained, working: false })?.failure).toEqual(extraUsage)
  })
})

describe('runFailureViewOf', () => {
  it('shows the provider message and the account label', () => {
    const view = runFailureViewOf({ attention: attentionOf(extraUsage), accountLabelOf })

    expect(view.title).toBe('The run failed')
    expect(view.detail).toBe(extraUsage.message)
    expect(view.meta).toBe('dennislysenko@hotmail.com, claude-opus-5-5')
  })

  it('names the account in the message when the provider refused its quota', () => {
    const view = runFailureViewOf({ attention: attentionOf(quota), accountLabelOf })

    expect(view.detail).toContain('dennislysenko@hotmail.com')
  })

  it('always offers switch model', () => {
    const view = runFailureViewOf({ attention: attentionOf(extraUsage), accountLabelOf })

    expect(view.actions.map((action) => action.label)).toEqual(['Retry', 'Switch model'])
  })

  it('marks the pending retry', () => {
    const view = runFailureViewOf({
      attention: attentionOf(extraUsage),
      accountLabelOf,
      pending: ERunRemedy.Retry,
    })

    expect(view.actions[0]).toMatchObject({
      pending: true,
      pendingLabel: 'Retrying…',
      disabled: true,
    })
  })
})
