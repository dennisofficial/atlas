import { describe, expect, it } from 'bun:test'

import { toolCallsFrom, toolViewsFrom } from '../read-calls'
import { ECallState } from '../tool-runs'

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
    output: { path: 'a.ts' },
    modelText: '1\thello',
    at: '2026-12-21T10:00:02.000Z',
  },
]

const denied = [
  {
    type: 'tool-called',
    threadId: 't1',
    callId: 'deny',
    name: 'bash',
    input: { command: 'rm -rf /' },
    at: '2026-12-21T10:00:00.000Z',
  },
  {
    type: 'tool-denied',
    threadId: 't1',
    callId: 'deny',
    name: 'bash',
    at: '2026-12-21T10:00:01.500Z',
  },
]

const failed = [
  {
    type: 'tool-called',
    threadId: 't1',
    callId: 'boom',
    name: 'read',
    input: { path: 'a.ts' },
    at: '2026-12-21T10:00:00.000Z',
  },
  {
    type: 'tool-result',
    threadId: 't1',
    callId: 'boom',
    name: 'read',
    error: { message: 'ENOENT' },
    at: '2026-12-21T10:00:00.250Z',
  },
]

const anonymous = [
  { type: 'dynamic-tool', toolName: 'read', state: 'input-available', input: { path: 'a.ts' } },
  { type: 'dynamic-tool', toolName: 'read', state: 'input-available', input: { path: 'b.ts' } },
]

describe('reading stored lifecycle rows', () => {
  it('pairs a call with its result into one settled call', () => {
    const calls = toolCallsFrom(stored)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.state).toBe(ECallState.Ok)
  })

  it('pairs a call with its result into one settled view with its elapsed time', () => {
    const views = toolViewsFrom(stored)
    expect(views).toHaveLength(1)
    expect(views[0]?.live).toBe(false)
    expect(views[0]?.elapsedMs).toBe(2000)
  })

  it('keeps the terminal timestamp of a denial', () => {
    const [view] = toolViewsFrom(denied)
    expect(toolViewsFrom(denied)).toHaveLength(1)
    expect(view?.state).toBe(ECallState.Denied)
    expect(view?.elapsedMs).toBe(1500)
  })

  it('keeps the terminal timestamp of an error result', () => {
    const [view] = toolViewsFrom(failed)
    expect(toolViewsFrom(failed)).toHaveLength(1)
    expect(view?.failed).toBe(true)
    expect(view?.elapsedMs).toBe(250)
  })

  it('does not invent an elapsed time for an open call', () => {
    const [view] = toolViewsFrom([stored[0]])
    expect(view?.live).toBe(true)
    expect(view?.elapsedMs).toBeNull()
  })

  it('keeps a stamp the row already settled with', () => {
    const stamped = [{ ...stored[1], settledAt: '2026-12-21T10:00:05.000Z' }]
    expect(toolViewsFrom([...stored.slice(0, 1), ...stamped])[0]?.elapsedMs).toBe(5000)
  })
})

describe('reading parts without an id', () => {
  it('gives each anonymous part its own stable key', () => {
    expect(toolViewsFrom(anonymous).map((view) => view.callId)).toEqual(['part-0', 'part-1'])
  })

  it('gives the same keys on a second render', () => {
    expect(toolViewsFrom(anonymous).map((view) => view.callId)).toEqual(
      toolViewsFrom(anonymous).map((view) => view.callId),
    )
  })

  it('gives anonymous calls the same keys as their views', () => {
    expect(toolCallsFrom(anonymous).map((call) => String(call.callId))).toEqual(
      toolViewsFrom(anonymous).map((view) => String(view.callId)),
    )
  })

  it('keeps an explicit id as it is', () => {
    const named = [{ ...anonymous[0], toolCallId: 'call-9' }, anonymous[1]]
    expect(toolViewsFrom(named).map((view) => view.callId)).toEqual(['call-9', 'part-1'])
  })
})

const answered = (approved: boolean): Record<string, unknown> => ({
  id: 'm1',
  role: 'assistant',
  parts: [
    {
      type: 'tool-bash',
      toolCallId: 'c1',
      state: 'approval-responded',
      input: { command: 'bun run release' },
      approval: { id: 'approval-1', approved, reason: 'It publishes.' },
    },
  ],
})

describe('reading an answered approval part', () => {
  it('runs the call after an approval, with no approval left to offer', () => {
    const [view] = toolViewsFrom([answered(true)])

    expect(view?.state).toBe(ECallState.Pending)
    expect(view?.live).toBe(true)
    expect(view?.approval).toBeUndefined()
  })

  it('settles a denial as denied and keeps its reason', () => {
    const [view] = toolViewsFrom([answered(false)])

    expect(view?.state).toBe(ECallState.Denied)
    expect(view?.live).toBe(false)
    expect(view?.detail.lines).toEqual(['It publishes.'])
    expect(view?.approval).toBeUndefined()
  })

  it('still waits on a request nobody answered', () => {
    const [call] = toolCallsFrom([
      {
        type: 'tool-bash',
        toolCallId: 'c2',
        state: 'approval-requested',
        input: { command: 'bun run release' },
        approval: { id: 'approval-2' },
      },
    ])

    expect(call?.state).toBe(ECallState.AwaitingApproval)
  })
})
