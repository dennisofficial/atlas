import { describe, expect, it } from 'bun:test'

import { log } from '../../assembly/__tests__/log-fixture'
import type { EventDraft } from '../../events/body'
import { toCallId } from '../../events/ids'
import { ROTATE_CONTEXT_TOOL_NAME, rotateRequestOf } from '../rotate-request'

const requested = (args: { callId: string; input?: unknown }): EventDraft => ({
  type: 'tool-called',
  callId: toCallId(args.callId),
  name: ROTATE_CONTEXT_TOOL_NAME,
  input: args.input ?? {},
  ordinal: 0,
})

const settled = (args: { callId: string; failed?: boolean }): EventDraft => ({
  type: 'tool-result',
  callId: toCallId(args.callId),
  name: ROTATE_CONTEXT_TOOL_NAME,
  output: 'ok',
  ...(args.failed === true ? { error: { message: 'no' } } : {}),
})

const rotated: EventDraft = { type: 'rotated', handoff: 'the brief' }

describe('rotateRequestOf', () => {
  it('is undefined on a thread that never asked', () => {
    expect(rotateRequestOf(log([{ type: 'user-said', text: 'hi' }]))).toBeUndefined()
  })

  it('is the settled request with its instructions', () => {
    const events = log([
      requested({ callId: 'call-1', input: { instructions: '  keep the plan  ' } }),
      settled({ callId: 'call-1' }),
    ])
    expect(rotateRequestOf(events)).toEqual({
      callId: toCallId('call-1'),
      instructions: 'keep the plan',
    })
  })

  it('waits for the result', () => {
    expect(rotateRequestOf(log([requested({ callId: 'call-1' })]))).toBeUndefined()
  })

  it('skips a failed request', () => {
    const events = log([
      requested({ callId: 'call-1' }),
      settled({ callId: 'call-1', failed: true }),
    ])
    expect(rotateRequestOf(events)).toBeUndefined()
  })

  it('is consumed by the next rotation', () => {
    const events = log([requested({ callId: 'call-1' }), settled({ callId: 'call-1' }), rotated])
    expect(rotateRequestOf(events)).toBeUndefined()
  })

  it('is a request made after the rotation', () => {
    const events = log([
      requested({ callId: 'call-1' }),
      settled({ callId: 'call-1' }),
      rotated,
      requested({ callId: 'call-2' }),
      settled({ callId: 'call-2' }),
    ])
    expect(rotateRequestOf(events)).toEqual({ callId: toCallId('call-2') })
  })

  it('is the last of two requests', () => {
    const events = log([
      requested({ callId: 'call-1', input: { instructions: 'first' } }),
      settled({ callId: 'call-1' }),
      requested({ callId: 'call-2', input: { instructions: 'second' } }),
      settled({ callId: 'call-2' }),
    ])
    expect(rotateRequestOf(events)?.instructions).toBe('second')
  })

  it('drops unparsable and empty instructions', () => {
    const unparsable = log([
      requested({ callId: 'call-1', input: { instructions: 42 } }),
      settled({ callId: 'call-1' }),
    ])
    expect(rotateRequestOf(unparsable)).toEqual({ callId: toCallId('call-1') })
    const empty = log([
      requested({ callId: 'call-1', input: { instructions: '   ' } }),
      settled({ callId: 'call-1' }),
    ])
    expect(rotateRequestOf(empty)).toEqual({ callId: toCallId('call-1') })
  })

  it('ignores another tool', () => {
    const events = log([
      { type: 'tool-called', callId: toCallId('call-1'), name: 'bash', input: {}, ordinal: 0 },
      { type: 'tool-result', callId: toCallId('call-1'), name: 'bash', output: 'ok' },
    ])
    expect(rotateRequestOf(events)).toBeUndefined()
  })
})
