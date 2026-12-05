import { describe, expect, test } from 'bun:test'

import type { RecordEvent } from '@dltech/atlas-core'

import {
  awaitingStateOf,
  deliveringStateOf,
  operatorInputViewOf,
  sentStateOf,
} from '../operator-input-model'

const REQUEST = { callId: 'call-1', prompt: 'paste the token' }

const stamp = (seq: number, body: Record<string, unknown>): RecordEvent =>
  ({ seq, at: '2026-12-05T00:00:00.000Z', ...body }) as unknown as RecordEvent

const PARKED = stamp(1, {
  type: 'tool-parked',
  callId: 'call-1',
  name: 'operator_input',
  request: { kind: 'input', prompt: REQUEST.prompt },
})

const RECEIPT = stamp(2, {
  type: 'input-posted',
  inboxId: 4,
  kind: 'operator-answer',
  postedAt: '2026-12-05T00:00:01.000Z',
  callId: 'call-1',
})

describe('operatorInputViewOf', () => {
  test('keeps the local state while the log holds no receipt', () => {
    const local = awaitingStateOf({ request: REQUEST })
    expect(operatorInputViewOf({ local, events: [PARKED], sandboxWaking: false })).toBe(local)
  })

  test('a receipt in the log shows the answer as received, even after a remount', () => {
    const local = awaitingStateOf({ request: REQUEST })
    expect(operatorInputViewOf({ local, events: [PARKED, RECEIPT], sandboxWaking: false })).toEqual(
      {
        kind: 'received',
        request: local.request,
        typed: '',
        waitText: 'Answer received. Delivering it to the session.',
      },
    )
  })

  test('a receipt replaces the sending state and names a waking sandbox', () => {
    const local = deliveringStateOf({
      request: awaitingStateOf({ request: REQUEST }).request,
      typed: 's3cret',
    })
    const view = operatorInputViewOf({ local, events: [PARKED, RECEIPT], sandboxWaking: true })
    expect(view).toMatchObject({
      kind: 'received',
      typed: 's3cret',
      waitText: 'Answer received. Waiting for the sandbox to wake.',
    })
  })

  test('a sent answer stays sent until the log holds its receipt', () => {
    const request = awaitingStateOf({ request: REQUEST }).request
    const local = sentStateOf({ request, typed: 's3cret' })
    expect(operatorInputViewOf({ local, events: [PARKED], sandboxWaking: false })).toBe(local)
    expect(
      operatorInputViewOf({ local, events: [PARKED, RECEIPT], sandboxWaking: false }),
    ).toMatchObject({ kind: 'received' })
  })

  test('a receipt for another call does not count', () => {
    const local = awaitingStateOf({ request: REQUEST })
    const other = stamp(3, { ...RECEIPT, callId: 'call-2' })
    expect(operatorInputViewOf({ local, events: [PARKED, other], sandboxWaking: false })).toBe(
      local,
    )
  })

  test('no request shows nothing', () => {
    expect(operatorInputViewOf({ local: null, events: [RECEIPT], sandboxWaking: false })).toBeNull()
  })
})
