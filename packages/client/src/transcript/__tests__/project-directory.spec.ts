import { EExecutionLocation, EWorktreeExit } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { deriveTranscript } from '../derive-transcript'
import { classify } from '@dltech/atlas-tool-view'
import { EEntryKind, type ToolsRanEntry } from '../transcript-model'
import { log, started, stepOne, toolInputDelta, toolInputStart } from './fixture'
import { called, result } from './tool-fixture'

const REPO = '/atlas/workspaces/repo'
const TREE = `${REPO}/.atlas/worktrees/dennis/x`

const bornCloud = {
  type: 'location-changed',
  from: EExecutionLocation.Host,
  to: EExecutionLocation.Cloud,
  cwd: REPO,
} as const

const entered = { type: 'worktree-entered', path: TREE, branch: 'dennis/x' } as const

const exited = {
  type: 'worktree-exited',
  path: TREE,
  action: EWorktreeExit.Keep,
  returnTo: REPO,
} as const

const edited = (args: { n: number; path: string }) => [
  called({ n: args.n, name: 'edit', input: { path: args.path, oldString: 'a', newString: 'b' } }),
  result({ n: args.n, name: 'edit', output: { path: args.path } }),
]

const runs = (entries: readonly { kind: EEntryKind }[]): ToolsRanEntry[] =>
  entries.filter((entry): entry is ToolsRanEntry => entry.kind === EEntryKind.ToolsRan)

describe('the directory a tool call was made in', () => {
  it('follows the session across a worktree and back, so every path is relative to it', () => {
    const events = log([
      { type: 'user-said', text: 'edit three files' },
      bornCloud,
      ...edited({ n: 1, path: `${REPO}/src/before.ts` }),
      entered,
      ...edited({ n: 2, path: `${TREE}/src/a.ts` }),
      exited,
      ...edited({ n: 3, path: `${REPO}/src/after.ts` }),
    ])

    const calls = runs(deriveTranscript({ events, signals: [] }).entries).flatMap(
      (entry) => entry.run.calls,
    )

    expect(calls.map((call) => call.cwd)).toEqual([REPO, TREE, REPO])
    expect(calls.map((call) => classify({ call, cwd: call.cwd ?? '' }).line)).toEqual([
      'Edited src/before.ts',
      'Edited src/a.ts',
      'Edited src/after.ts',
    ])
  })

  it('gives a call still arriving the directory of the last settled one', () => {
    const events = log([bornCloud, entered, ...edited({ n: 1, path: `${TREE}/src/a.ts` })])
    const signals = [
      started(stepOne),
      toolInputStart({ stepId: stepOne, callId: 'live-1', name: 'edit' }),
      toolInputDelta({ stepId: stepOne, callId: 'live-1', text: `{"path":"${TREE}/src/b.ts",` }),
    ]

    const live = runs(deriveTranscript({ events, signals }).entries).at(-1)

    expect(live?.run.calls.map((call) => call.cwd)).toEqual([TREE])
    expect(live?.run.calls.map((call) => classify({ call, cwd: call.cwd ?? '' }).line)).toEqual([
      'src/b.ts',
    ])
  })

  it('gives the first call still arriving the directory folded through the latest event', () => {
    const events = log([bornCloud, entered])
    const signals = [
      started(stepOne),
      toolInputStart({ stepId: stepOne, callId: 'live-1', name: 'edit' }),
      toolInputDelta({ stepId: stepOne, callId: 'live-1', text: `{"path":"${TREE}/src/b.ts",` }),
    ]

    const live = runs(deriveTranscript({ events, signals }).entries).at(-1)

    expect(live?.run.calls.map((call) => call.cwd)).toEqual([TREE])
  })

  it('reads a windowed call’s directory off the call, though the fold lost the birth', () => {
    const events = log([
      called({
        n: 1,
        name: 'edit',
        input: { path: `${TREE}/src/a.ts`, oldString: 'a', newString: 'b' },
        cwd: TREE,
      }),
      result({ n: 1, name: 'edit', output: { path: `${TREE}/src/a.ts` } }),
    ])

    const calls = runs(deriveTranscript({ events, signals: [] }).entries).flatMap(
      (entry) => entry.run.calls,
    )

    expect(calls.map((call) => call.cwd)).toEqual([TREE])
    expect(calls.map((call) => classify({ call, cwd: call.cwd ?? '' }).line)).toEqual([
      'Edited src/a.ts',
    ])
  })
})
