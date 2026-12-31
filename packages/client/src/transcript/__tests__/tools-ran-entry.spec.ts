import { ECallState, type ToolCall } from '@dltech/atlas-tool-view'
import { describe, expect, it } from 'bun:test'

import { EAuthor, EEntryKind, toolsRanEntry } from '../transcript-model'
import { callId } from './tool-fixture'

const bash = (args: { n: number; state: ECallState }): ToolCall => ({
  callId: callId(args.n),
  name: 'bash',
  input: { command: 'ls' },
  output: undefined,
  modelText: '',
  state: args.state,
  note: null,
  at: null,
  settledAt: null,
  attachments: [],
})

const runOf = (states: readonly ECallState[]) => ({
  key: 'run-key',
  openedBy: callId(1),
  calls: states.map((state, index) => bash({ n: index + 1, state })),
})

describe('the transcript row of a tool run', () => {
  it('carries the run under its key as a finished model row', () => {
    const run = runOf([ECallState.Ok, ECallState.Ok])

    const entry = toolsRanEntry(run)

    expect(entry).toEqual({
      kind: EEntryKind.ToolsRan,
      author: EAuthor.Model,
      key: 'run-key',
      text: 'Listed 2 directories',
      streaming: false,
      interrupted: false,
      run,
    })
    expect(entry.run).toBe(run)
  })

  it.each([ECallState.Pending, ECallState.AwaitingApproval])(
    'streams while one call of the run is %s',
    (open) => {
      expect(toolsRanEntry(runOf([ECallState.Ok, open])).streaming).toBe(true)
    },
  )

  it.each([ECallState.Ok, ECallState.Failed, ECallState.Denied])(
    'stops streaming once the call is %s',
    (state) => {
      expect(toolsRanEntry(runOf([state])).streaming).toBe(false)
    },
  )
})
