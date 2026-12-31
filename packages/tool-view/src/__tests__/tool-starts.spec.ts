import { describe, expect, it } from 'bun:test'

import { EDecision, type EventDraft } from '@dltech/atlas-core'

import { ECallState, toolRuns, type ToolCall } from '../tool-runs'
import { toolViewOf } from '../view/tool-view'
import { ETone } from '../view/types'
import { workCallOf } from '../work-call'
import { EWorkStep, workSummaryOf } from '../work-summary'
import { called, callId, clocked, denied, result } from './tool-fixture'

const dispatched = (n: number, name: string): EventDraft => ({
  type: 'tool-dispatched',
  callId: callId(n),
  name,
})

const CHECK_THEN_READ = [
  called({ n: 1, name: 'bash', input: { command: 'bun test' } }),
  called({ n: 2, name: 'read', input: { path: 'a.md' } }),
  called({ n: 3, name: 'grep', input: { pattern: 'x' } }),
]

const at = (second: number): string => new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString()

const callsOf = (drafts: readonly EventDraft[]): readonly ToolCall[] =>
  toolRuns(clocked(drafts.map((draft, index) => ({ draft, at: at(index) })))).flatMap(
    (run) => run.calls,
  )

const waitingOf = (drafts: readonly EventDraft[]): boolean[] =>
  callsOf(drafts).map((call) => call.waiting === true)

describe('a call held back by an earlier call of its step', () => {
  it('waits while the command before it runs', () => {
    expect(waitingOf([...CHECK_THEN_READ, dispatched(1, 'bash')])).toEqual([false, true, true])
  })

  it('stops waiting once the command settles and it starts', () => {
    const drafts = [
      ...CHECK_THEN_READ,
      dispatched(1, 'bash'),
      result({ n: 1, name: 'bash' }),
      dispatched(2, 'read'),
      dispatched(3, 'grep'),
    ]

    expect(waitingOf(drafts)).toEqual([false, false, false])
  })

  it('waits behind a call that asks for approval, and not behind one that was denied', () => {
    const asking: EventDraft = { type: 'approval-requested', callId: callId(1), reason: 'why' }
    const refused: EventDraft = {
      type: 'approval-answered',
      callId: callId(1),
      decision: EDecision.Deny,
    }

    expect(waitingOf([...CHECK_THEN_READ, asking])).toEqual([false, true, true])
    expect(
      waitingOf([
        ...CHECK_THEN_READ,
        asking,
        refused,
        denied({ n: 1, name: 'bash', reason: 'no' }),
      ]),
    ).toEqual([false, false, false])
  })

  it('never marks a call of a log that kept no dispatches', () => {
    expect(waitingOf(CHECK_THEN_READ)).toEqual([false, false, false])
  })

  it('stays open and pending, toned down, and says so in the live line', () => {
    const held = callsOf([...CHECK_THEN_READ, dispatched(1, 'bash')])[1]
    if (held === undefined) throw new Error('the fixture produced no second call')
    const view = toolViewOf({ call: held })

    expect(held.state).toBe(ECallState.Pending)
    expect(view.live).toBe(true)
    expect(view.waiting).toBe(true)
    expect(view.tone).toBe(ETone.Muted)
    expect(workCallOf({ call: held, cwd: '' }).live).toBe('Waiting for an earlier call')
  })
})

describe('calls that run in parallel', () => {
  const THREE_READS = [
    called({ n: 1, name: 'read', input: { path: 'a.md' } }),
    called({ n: 2, name: 'grep', input: { pattern: 'x' } }),
    called({ n: 3, name: 'read', input: { path: 'b.md' } }),
  ]

  it('never wait for each other, whichever started first', () => {
    expect(waitingOf([...THREE_READS, dispatched(1, 'read')])).toEqual([false, false, false])
    expect(waitingOf([...THREE_READS, dispatched(2, 'grep')])).toEqual([false, false, false])
  })

  it('hold back the command after them, and the read after that command', () => {
    const drafts = [
      called({ n: 1, name: 'read', input: { path: 'a.md' } }),
      called({ n: 2, name: 'bash', input: { command: 'bun test' } }),
      called({ n: 3, name: 'read', input: { path: 'b.md' } }),
      dispatched(1, 'read'),
    ]

    expect(waitingOf(drafts)).toEqual([false, true, true])
  })

  it('wait behind an edit', () => {
    const drafts = [
      called({ n: 1, name: 'edit', input: { path: 'a.md' } }),
      called({ n: 2, name: 'read', input: { path: 'a.md' } }),
      dispatched(1, 'edit'),
    ]

    expect(waitingOf(drafts)).toEqual([false, true])
  })

  it('wait behind a read that asks for approval', () => {
    const asking: EventDraft = { type: 'approval-requested', callId: callId(1), reason: 'why' }

    expect(waitingOf([...THREE_READS, asking])).toEqual([false, true, true])
  })
})

describe('the live line of a step with held calls', () => {
  it('names the command that runs, not the last call of the step', () => {
    const calls = callsOf([...CHECK_THEN_READ, dispatched(1, 'bash')])
    const steps = calls.map((call) => ({
      kind: EWorkStep.Call as const,
      call: workCallOf({ call, cwd: '' }),
    }))

    expect(workSummaryOf(steps).live).toBe('Running bun test')
  })
})

describe('the duration of a call that waited first', () => {
  it('counts from its start, not from when the model asked for it', () => {
    const calls = callsOf([
      ...CHECK_THEN_READ,
      dispatched(1, 'bash'),
      result({ n: 1, name: 'bash' }),
      dispatched(2, 'read'),
      result({ n: 2, name: 'read' }),
    ])

    expect(calls.map((call) => toolViewOf({ call }).elapsedMs)).toEqual([1000, 1000, null])
  })
})
