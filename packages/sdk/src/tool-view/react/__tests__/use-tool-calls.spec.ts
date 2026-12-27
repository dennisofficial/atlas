import { describe, expect, test } from 'bun:test'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'

import { toCallId } from '@dltech/atlas-core'
import { ToolCall, type ToolDecision } from '@dltech/atlas-tool-view/react'
import { ECallState, type ToolCallInput, type ToolView } from '@dltech/atlas-tool-view'

import { toolCallsIn, toolViewsIn } from '../../calls'
import { useToolCalls } from '../../use-tool-calls'

const message = (...parts: readonly unknown[]): Record<string, unknown> => ({
  id: 'm1',
  role: 'assistant',
  parts,
})

const bash = {
  type: 'tool-bash',
  toolCallId: 'c1',
  state: 'output-available',
  input: { command: 'bun test' },
  output: { exitCode: 0, stdout: 'pass' },
}

const aCall = (args: {
  name: string
  state: ECallState
  input?: unknown
  approvalId?: string
}): ToolCallInput => ({
  callId: toCallId('call-normalized'),
  name: args.name,
  input: args.input ?? {},
  output: undefined,
  modelText: '',
  state: args.state,
  note: null,
  at: null,
  settledAt: null,
  attachments: [],
  ...(args.approvalId === undefined ? {} : { approvalId: args.approvalId }),
})

describe('the SDK reader', () => {
  test('reads the tool parts inside AI SDK UI messages', () => {
    const calls = toolCallsIn([
      message(bash, { type: 'text', text: 'done' }, { type: 'tool-read', toolCallId: 'c2' }),
    ])

    expect(calls.map((call) => call.name)).toEqual(['bash', 'read'])
  })

  test('names parts without an id so two calls do not collide', () => {
    const anonymous = [
      { type: 'dynamic-tool', toolName: 'read', state: 'input-available', input: { path: 'a' } },
      { type: 'dynamic-tool', toolName: 'read', state: 'input-available', input: { path: 'b' } },
    ]
    expect(toolViewsIn(anonymous).map((view) => view.callId)).toEqual(['part-0', 'part-1'])
  })

  test('pairs a stored call with its result into one settled view', () => {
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
    const views = toolViewsIn(stored)
    expect(views).toHaveLength(1)
    expect(views[0]?.live).toBe(false)
    expect(views[0]?.elapsedMs).toBe(2000)
  })

  test('withholds the input the event policy marks', () => {
    const calls = toolCallsIn([
      message({ ...bash, policy: { input: 'withheld' } }),
      { type: 'event', event: { type: 'tool-called', callId: 'c9', name: 'read', input: {} } },
    ])

    expect(calls[0]?.input).toBeUndefined()
    expect(calls[1]?.name).toBe('read')
  })

  test('keeps the approval id, reason and exact input', () => {
    const [view] = toolViewsIn([
      message({
        type: 'tool-bash',
        toolCallId: 'c3',
        state: 'approval-requested',
        input: { command: 'bun run release' },
        approval: { id: 'approval-7', reason: 'It publishes.' },
      }),
    ])

    expect(view?.state).toBe(ECallState.AwaitingApproval)
    expect(view?.approval).toEqual({
      approvalId: 'approval-7',
      callId: 'c3',
      reason: 'It publishes.',
      input: { command: 'bun run release' },
    })
  })

  test('counts a non-zero exit as failed and keeps a view unchanged', () => {
    const failed = toolViewsIn([message({ ...bash, output: { exitCode: 1, stdout: 'fail' } })])[0]
    const passed = toolViewsIn([message(bash)])[0]

    expect(failed?.failed).toBe(true)
    expect(failed?.state).toBe(ECallState.Failed)
    expect(toolViewsIn([passed as ToolView])).toEqual([passed as ToolView])
  })

  test('resolves a path against the given cwd', () => {
    const [view] = toolViewsIn(
      [
        message({
          type: 'tool-read',
          toolCallId: 'c4',
          state: 'output-available',
          input: { path: '/repo/src/a.ts' },
          output: {},
        }),
      ],
      '/repo',
    )

    expect(view?.path).toBe('src/a.ts')
  })

  test('keeps a normalized pending call pending', () => {
    const call = aCall({ name: 'read', state: ECallState.Pending, input: { path: 'a.ts' } })
    const [view] = toolViewsIn([call])
    expect(view?.state).toBe(ECallState.Pending)
  })

  test('keeps a normalized awaiting call and its approval id', () => {
    const call = aCall({
      name: 'bash',
      state: ECallState.AwaitingApproval,
      approvalId: 'approval-7',
    })
    const [view] = toolViewsIn([call])
    expect(view?.state).toBe(ECallState.AwaitingApproval)
    expect(view?.approval?.approvalId).toBe('approval-7')
  })

  test('pairs a stored call row with its result into one call', () => {
    const views = toolViewsIn([
      { type: 'tool-called', name: 'read', callId: 'same', input: { path: 'a.ts' } },
      {
        type: 'tool-result',
        name: 'read',
        callId: 'same',
        output: { path: 'a.ts' },
        modelText: '1\thello',
      },
    ])

    expect(views).toHaveLength(1)
    expect(views[0]?.live).toBe(false)
    expect(views[0]?.detail.lines).toEqual(['1\thello'])
  })

  test('normalizes per item so a view keeps its target beside a part', () => {
    const view = toolViewsIn([bash])[0]
    expect(view).toBeDefined()
    expect(toolViewsIn([view, { ...bash, toolCallId: 'other' }])[0]).toBe(view)
  })

  test('keeps the modelText a prebuilt read carries through a JSON round trip', () => {
    const result = JSON.parse(
      JSON.stringify({
        type: 'tool-result',
        name: 'read',
        callId: 'r1',
        output: { path: 'a.ts', lines: 1, truncated: false, modelText: '1\tconst a = 1' },
      }),
    ) as Record<string, unknown>
    const [view] = toolViewsIn([result])
    expect(view?.detail.lines).toEqual(['1\tconst a = 1'])
  })

  test('reads the AI SDK approval requestReason', () => {
    const [view] = toolViewsIn([
      message({
        ...bash,
        state: 'approval-requested',
        output: undefined,
        approval: { id: 'approval-1', requestReason: 'Needs permission to publish' },
      }),
    ])
    expect(view?.approval?.reason).toBe('Needs permission to publish')
  })

  test('reads an approved answer as a running call with no approval to offer', () => {
    const [view] = toolViewsIn([
      message({
        type: 'tool-bash',
        toolCallId: 'c5',
        state: 'approval-responded',
        input: { command: 'bun run release' },
        approval: { id: 'approval-7', approved: true },
      }),
    ])

    expect(view?.state).toBe(ECallState.Pending)
    expect(view?.live).toBe(true)
    expect(view?.approval).toBeUndefined()
  })

  test('reads a denied answer as a settled denial that keeps its reason', () => {
    const [view] = toolViewsIn([
      message({
        type: 'tool-bash',
        toolCallId: 'c6',
        state: 'approval-responded',
        input: { command: 'bun run release' },
        approval: { id: 'approval-8', approved: false, reason: 'It publishes.' },
      }),
    ])

    expect(view?.state).toBe(ECallState.Denied)
    expect(view?.live).toBe(false)
    expect(view?.detail.lines).toEqual(['It publishes.'])
    expect(view?.approval).toBeUndefined()
  })

  test('offers no actionable approval buttons after either answer', () => {
    const decisions: ToolDecision[] = []
    const renderCard = (view: ToolView) =>
      renderToString(
        createElement(
          ToolCall.Root,
          { view, onDecision: (decision) => decisions.push(decision) },
          createElement(ToolCall.Approval),
          createElement(ToolCall.Approve, null, 'Approve'),
          createElement(ToolCall.Deny, null, 'Deny'),
        ),
      )
    const answered = (approved: boolean) =>
      toolViewsIn([
        message({
          type: 'tool-bash',
          toolCallId: 'c7',
          state: 'approval-responded',
          input: { command: 'bun run release' },
          approval: { id: 'approval-9', approved },
        }),
      ])[0]

    for (const approved of [true, false]) {
      const html = renderCard(answered(approved) as ToolView)
      expect(html).not.toContain('data-part="approval"')
      expect(html).toContain('disabled=""')
    }
    expect(decisions).toHaveLength(0)
  })

  test('marks every nonzero-exit command failed', () => {
    const [view] = toolViewsIn([
      message({
        ...bash,
        input: { command: 'grep needle a.ts' },
        output: { exitCode: 1, stdout: '' },
      }),
    ])
    expect(view?.state).toBe(ECallState.Failed)
    expect(view?.failed).toBe(true)
  })
})

describe('useToolCalls', () => {
  test('returns the same views in a render', () => {
    const Read = ({ items }: { items: readonly unknown[] }) => {
      const views = useToolCalls(items)
      return createElement('span', null, `${views.length}:${views[0]?.kind}`)
    }

    expect(renderToString(createElement(Read, { items: [message(bash)] }))).toBe(
      '<span>1:shell</span>',
    )
  })
})
