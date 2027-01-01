import { describe, expect, it } from 'bun:test'

import { ECallState, EEditBody, type ToolCall } from '@dltech/atlas-client/transcript'
import { toCallId } from '@dltech/atlas-core'

import { changeOf } from '../change-rows'
import { toolRowModelOf } from '../tool-row-model'

const editCall = (extra: Partial<ToolCall> = {}): ToolCall => ({
  callId: toCallId('c1'),
  name: 'edit',
  input: { path: 'src/a.ts' },
  output: {
    path: 'src/a.ts',
    diff: '--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,1 +1,2 @@\n one\n+const two = 2\n',
  },
  modelText: 'Edited src/a.ts',
  state: ECallState.Ok,
  note: null,
  at: '2026-12-25T10:00:00.000Z',
  settledAt: '2026-12-25T10:00:02.000Z',
  attachments: [],
  ...extra,
})

const rowOf = (call: ToolCall) => {
  const change = changeOf(call)
  return { change, ...toolRowModelOf({ call, change }) }
}

describe('toolRowModelOf', () => {
  it('keeps an edit closed over its diff and says what it changed', () => {
    const row = rowOf(editCall())

    expect(row.startsOpen).toBe(false)
    expect(row.canOpen).toBe(true)
    expect(row.change?.kind).toBe(EEditBody.Diff)
    expect(row.description).toBe('+1 −0   2s')
  })

  it('keeps a file closed while it is being written', () => {
    const row = rowOf(
      editCall({
        name: 'write',
        input: { path: 'src/a.ts', content: 'const a = 1' },
        output: undefined,
        modelText: '',
        state: ECallState.Pending,
        settledAt: null,
      }),
    )

    expect(row.startsOpen).toBe(false)
    expect(row.canOpen).toBe(true)
    expect(row.change?.kind).toBe(EEditBody.Content)
  })

  it('opens a failed edit onto why it failed', () => {
    const row = rowOf(
      editCall({ state: ECallState.Failed, output: undefined, modelText: 'no match' }),
    )

    expect(row.change).toBeUndefined()
    expect(row.output).toBe('no match')
    expect(row.startsOpen).toBe(true)
  })

  it('says a held call waits', () => {
    const held = { state: ECallState.Pending, settledAt: null, output: undefined, modelText: '' }

    expect(rowOf(editCall({ ...held, waiting: true })).description).toBe('Waiting')
    expect(rowOf(editCall(held)).description).toBe('')
  })

  it('lets a command open while it waits, runs and after it ends', () => {
    const bash = { name: 'bash', input: { command: 'bun test' }, output: undefined, modelText: '' }
    const unsettled = { ...bash, state: ECallState.Pending, settledAt: null }

    for (const call of [
      editCall({ ...unsettled, waiting: true }),
      editCall(unsettled),
      editCall(bash),
    ]) {
      const row = rowOf(call)

      expect(row.canOpen).toBe(true)
      expect(row.startsOpen).toBe(false)
      expect(row.command?.command).toBe('bun test')
    }
  })

  it('opens a failed command that printed nothing', () => {
    const row = rowOf(
      editCall({
        name: 'bash',
        input: { command: 'false' },
        output: { stdout: '', stderr: '', exitCode: 1 },
        modelText: '',
        state: ECallState.Failed,
      }),
    )

    expect(row.startsOpen).toBe(true)
    expect(row.command?.exitCode).toBe(1)
  })

  it('gives a call with nothing to show no toggle', () => {
    const row = rowOf(editCall({ name: 'read', output: { path: 'src/a.ts' }, modelText: '' }))

    expect(row.canOpen).toBe(false)
    expect(row.description).toBe('2s')
  })
})
