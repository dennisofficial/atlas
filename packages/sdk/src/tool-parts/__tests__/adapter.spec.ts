import { describe, expect, test } from 'bun:test'

import { ECallState, toolViewsOf } from '@dltech/atlas-tool-view'

import { toolCallOf, toolCallsOf } from '../adapter'

const part = (args: Record<string, unknown>): Record<string, unknown> => ({
  type: 'tool-bash',
  toolCallId: 'call-1',
  input: { command: 'bun test' },
  ...args,
})

describe('toolCallOf', () => {
  test('reads a streaming part as pending', () => {
    const call = toolCallOf(part({ state: 'input-streaming', input: {} }))
    expect(call?.state).toBe(ECallState.Pending)
  })

  test('reads an available part with a zero exit as done', () => {
    const call = toolCallOf(part({ state: 'output-available', output: { exitCode: 0 } }))
    expect(call?.state).toBe(ECallState.Ok)
  })

  test('reads an available part with a non-zero exit as failed', () => {
    const call = toolCallOf(part({ state: 'output-available', output: { exitCode: 1 } }))
    expect(call?.state).toBe(ECallState.Failed)
  })

  test('reads a denial apart from an error', () => {
    expect(toolCallOf(part({ state: 'output-denied', output: undefined }))?.state).toBe(
      ECallState.Denied,
    )
    const denied = toolCallOf(part({ state: 'output-error', errorText: 'request denied' }))
    expect(denied?.state).toBe(ECallState.Denied)
    const broken = toolCallOf(part({ state: 'output-error', errorText: 'ENOENT' }))
    expect(broken?.state).toBe(ECallState.Failed)
    expect(broken?.note).toBe('ENOENT')
  })

  test('reads an approval request as awaiting approval', () => {
    expect(toolCallOf(part({ state: 'approval-requested', approval: { id: 'a' } }))?.state).toBe(
      ECallState.AwaitingApproval,
    )
  })

  test('reads an approved answer as a running call, not a request', () => {
    const call = toolCallOf(
      part({ state: 'approval-responded', approval: { id: 'a', approved: true } }),
    )
    expect(call?.state).toBe(ECallState.Pending)
  })

  test('reads a denied answer as denied and keeps its reason', () => {
    const call = toolCallOf(
      part({
        state: 'approval-responded',
        approval: { id: 'a', approved: false, reason: 'Not on this branch.' },
      }),
    )
    expect(call?.state).toBe(ECallState.Denied)
    expect(call?.note).toBe('Not on this branch.')
  })

  test('reads a stored failed row as failed and keeps its message', () => {
    const call = toolCallOf({
      type: 'event',
      event: { type: 'tool-result', callId: 'call-2', name: 'read', error: { message: 'no file' } },
    })
    expect(call?.state).toBe(ECallState.Failed)
    expect(call?.note).toBe('no file')
  })

  test('withholds the input the event policy marks', () => {
    const call = toolCallOf({
      type: 'tool-read',
      toolCallId: 'call-3',
      state: 'output-available',
      input: { path: '/secret' },
      output: {},
      policy: { input: 'withheld' },
    })
    expect(call?.input).toBeUndefined()
  })

  test('pairs a stored call with its result so the documented recipe gives one view', () => {
    const stored = [
      {
        type: 'tool-called',
        threadId: 't1',
        callId: 'same',
        name: 'read',
        input: { path: 'a.ts' },
        at: '2026-12-21T10:00:00.000Z',
      },
      {
        type: 'tool-result',
        threadId: 't1',
        callId: 'same',
        name: 'read',
        output: { path: 'a.ts', modelText: '1\thello' },
        at: '2026-12-21T10:00:02.000Z',
      },
    ]
    const calls = toolCallsOf(stored)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.state).toBe(ECallState.Ok)
    expect(calls[0]?.settledAt).toBe('2026-12-21T10:00:02.000Z')
    const views = toolViewsOf(calls)
    expect(views).toHaveLength(1)
    expect(views[0]?.live).toBe(false)
    expect(views[0]?.elapsedMs).toBe(2000)
  })

  test('names an unnamed part so two calls do not collide', () => {
    const calls = toolCallsOf([
      { type: 'dynamic-tool', toolName: 'read', state: 'input-available', input: { path: 'a' } },
      { type: 'dynamic-tool', toolName: 'read', state: 'input-available', input: { path: 'b' } },
    ])
    expect(calls.map((call) => String(call.callId))).toEqual(['part-0', 'part-1'])
  })

  test('reads the requestReason an approval request carries', () => {
    const call = toolCallOf(
      part({
        state: 'approval-requested',
        approval: { id: 'approval-1', requestReason: 'Needs permission to publish' },
      }),
    )
    expect(call?.note).toBe('Needs permission to publish')
  })

  test('keeps an approvalId that rides beside the call', () => {
    const call = toolCallOf(part({ state: 'approval-requested', approvalId: 'approval-7' }))
    expect(call?.approvalId).toBe('approval-7')
  })

  test('keeps the prose a prebuilt tool carries inside its output', () => {
    const call = toolCallOf(
      part({
        state: 'output-available',
        input: { path: 'a.ts' },
        output: { path: 'a.ts', lines: 1, truncated: false, modelText: '1\tconst a = 1' },
      }),
    )
    expect(call?.modelText).toBe('1\tconst a = 1')
  })

  test('recognizes a call that is already normalized', () => {
    const call = toolCallOf({
      callId: 'call-9',
      name: 'read',
      input: {},
      output: {},
      modelText: '',
      state: ECallState.AwaitingApproval,
      note: null,
      at: null,
      settledAt: null,
      attachments: [],
    })
    expect(call?.state).toBe(ECallState.AwaitingApproval)
  })
})
