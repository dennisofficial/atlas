import { describe, expect, it } from 'bun:test'

import { toCallId } from '@dltech/atlas-core'
import { mintEvents } from '@dltech/atlas-client/stream-fixture'
import { ANSWER_SENT_TEXT } from '@dltech/atlas-plugin-operator/client'

import { EAnswerPhase, operatorAnswerViewOf } from '../operator-answer-view'

const parked = (
  args: { callId: string; prompt: string; shell?: boolean } = {
    callId: 'call_1',
    prompt: 'Paste the login code',
  },
) => ({
  type: 'tool-parked',
  callId: toCallId(args.callId),
  name: 'operator_input',
  request:
    args.shell === true
      ? { kind: 'shell', prompt: args.prompt, shellId: 'shl_1' }
      : { kind: 'input', prompt: args.prompt },
})

const posted = (callId = 'call_1') => ({
  type: 'input-posted',
  inboxId: 7,
  kind: 'operator-answer',
  postedAt: '2026-12-05T10:00:00.000Z',
  callId,
})

const eventsOf = (bodies: readonly unknown[]) => mintEvents({ bodies: bodies as never })

const viewOf = (args: {
  events: ReturnType<typeof eventsOf>
  answer?: Parameters<typeof operatorAnswerViewOf>[0]['answer']
  sandboxWaking?: boolean
}) =>
  operatorAnswerViewOf({
    events: args.events,
    answer: args.answer ?? null,
    sandboxWaking: args.sandboxWaking ?? false,
  })

describe('operatorAnswerViewOf', () => {
  it('asks for nothing when no call is parked', () => {
    expect(viewOf({ events: [] })).toEqual({
      request: null,
      sending: false,
      declining: false,
      label: 'Answer',
      progress: undefined,
      error: undefined,
    })
  })

  it('carries the earliest parked question', () => {
    const view = viewOf({
      events: eventsOf([
        parked({ callId: 'call_1', prompt: 'first' }),
        parked({ callId: 'call_2', prompt: 'second' }),
      ]),
    })

    expect(view.request).toEqual({ callId: 'call_1', prompt: 'first', shell: false })
    expect(view.sending).toBe(false)
  })

  it('marks a shell request as shell', () => {
    const view = viewOf({
      events: eventsOf([parked({ callId: 'call_1', prompt: 'paste', shell: true })]),
    })

    expect(view.request).toMatchObject({ shell: true })
  })

  it('says Sending while the answer is in flight', () => {
    const view = viewOf({
      events: eventsOf([parked()]),
      answer: { callId: 'call_1', phase: EAnswerPhase.Sending, cancel: false },
    })

    expect(view).toMatchObject({
      sending: true,
      declining: false,
      label: 'Sending…',
      progress: 'Sending…',
    })
  })

  it('says Sent with the shared wait text once the post succeeds and before the host logs it', () => {
    const view = viewOf({
      events: eventsOf([parked()]),
      answer: { callId: 'call_1', phase: EAnswerPhase.Sent, cancel: true },
      sandboxWaking: true,
    })

    expect(view).toMatchObject({
      sending: true,
      declining: false,
      label: 'Sent',
      progress: ANSWER_SENT_TEXT,
    })
  })

  it('marks a decline in flight as declining', () => {
    const view = viewOf({
      events: eventsOf([parked()]),
      answer: { callId: 'call_1', phase: EAnswerPhase.Sending, cancel: true },
    })

    expect(view).toMatchObject({ sending: true, declining: true, label: 'Sending…' })
  })

  it('shows the received state from the log after a remount', () => {
    const view = viewOf({ events: eventsOf([parked(), posted()]) })

    expect(view).toMatchObject({
      sending: true,
      label: 'Received',
      progress: 'Answer received. Delivering it to the session.',
      error: undefined,
    })
  })

  it('says the sandbox is waking while a received answer waits for it', () => {
    const view = viewOf({ events: eventsOf([parked(), posted()]), sandboxWaking: true })

    expect(view.progress).toBe('Answer received. Waiting for the sandbox to wake.')
  })

  it('ignores a receipt for another call', () => {
    const view = viewOf({ events: eventsOf([parked(), posted('call_9')]) })

    expect(view).toMatchObject({ sending: false, label: 'Answer' })
  })

  it('carries the refusal of a failed answer for that call only', () => {
    const events = eventsOf([parked()])
    const failed = { callId: 'call_1', phase: EAnswerPhase.Failed, cancel: false, error: 'refused' }

    expect(viewOf({ events, answer: failed })).toMatchObject({
      sending: false,
      label: 'Answer',
      error: 'refused',
    })
    expect(viewOf({ events, answer: { ...failed, callId: 'call_9' } }).error).toBeUndefined()
  })

  it('drops the request once the stream settles the call', () => {
    const view = viewOf({
      events: eventsOf([
        parked(),
        {
          type: 'tool-result',
          callId: toCallId('call_1'),
          name: 'operator_input',
          output: { outcome: 'delivered', path: '/x', bytes: 4 },
        },
      ]),
    })

    expect(view.request).toBeNull()
  })
})
