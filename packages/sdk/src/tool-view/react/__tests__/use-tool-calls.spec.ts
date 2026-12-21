import { describe, expect, test } from 'bun:test'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'

import { ECallState, type ToolView } from '@dltech/atlas-tool-view'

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

describe('the SDK reader', () => {
  test('reads the tool parts inside AI SDK UI messages', () => {
    const calls = toolCallsIn([
      message(bash, { type: 'text', text: 'done' }, { type: 'tool-read', toolCallId: 'c2' }),
    ])

    expect(calls.map((call) => call.name)).toEqual(['bash', 'read'])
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
