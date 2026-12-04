import { describe, expect, it } from 'bun:test'

import {
  composeCommands,
  defineCommand,
  ECommandGroup,
  ECommandRunsIn,
} from '@dltech/atlas-commands'
import {
  chainEvents,
  EAgentStart,
  EAgentStatus,
  EInputConsumed,
  EShellStatus,
  ESetupPhase,
  EWorkspaceStep,
  EWorkspaceStepState,
  foldHostState,
  initialHostState,
  initialLoopState,
  loopStateOf,
  unfinishedCommandIdsOfState,
  ERunFailureKind,
  ETurnCause,
  toRunId,
  toThreadId,
  type Event,
  type InboxEntry,
  type RecordEventBody,
  type RecordEvent,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { drainNeedsHolder, outcomeCommandPending } from '../held-needs-holder'
import type { HeldSessionDeps } from '../held-session-deps'
import type { SessionRecord } from '../record/record-adapter'
import { withThreadSummaries } from './thread-summaries'

const THREAD = toThreadId('thr_1')
const RUN = toRunId('run_1')

const eventsOf = (bodies: readonly RecordEventBody[]): RecordEvent[] =>
  chainEvents({
    threadId: THREAD,
    runId: RUN,
    epoch: 1,
    at: '2026-11-12T03:00:00.000Z',
    bodies,
  })

const posted = (): RecordEventBody => ({
  type: 'input-posted',
  inboxId: 4,
  kind: 'message',
  postedAt: '2026-11-12T03:00:00.000Z',
  text: 'm4',
})

const ping = defineCommand({
  spec: {
    name: 'ping',
    summary: 'records a fact',
    group: ECommandGroup.Session,
    args: z.strictObject({}),
    runsIn: ECommandRunsIn.Host,
  },
})

const entry = (params: { inboxId: number; kind: string }): InboxEntry => ({
  sessionId: 'session-1',
  inboxId: params.inboxId,
  kind: params.kind,
  payload: '{}',
  postedAt: new Date().toISOString(),
  consumedSeq: null,
  threadId: null,
  senderSessionId: null,
})

const preparedRecord = (args: {
  events: readonly RecordEvent[]
  resumable?: boolean | undefined
}): SessionRecord =>
  ({
    eventCache: () => ({
      threadId: () => THREAD,
      bookkeeping: () => ({ workspace: () => ({ prepared: true, failure: undefined }) }),
      loopState: () =>
        args.resumable === true
          ? loopStateOf({ events: [...args.events] as unknown as Event[] })
          : initialLoopState(),
      windowEvents: () => [...args.events],
      hostState: () =>
        foldHostState({
          state: { ...initialHostState, threadId: THREAD },
          events: [...args.events],
        }),
      loopEventsAfter: () => [...args.events],
      visibleLoopEvents: () => [...args.events],
    }),
  }) as unknown as SessionRecord

const PARK_AT = '2026-11-25T10:00:00.000Z'
const NOW = '2026-11-12T03:00:00.000Z'

const needsHolder = (params: {
  entries: InboxEntry[]
  knowsPing: boolean
  events?: readonly RecordEvent[]
  childEvents?: readonly RecordEvent[]
  parked?: boolean | undefined
  resumable?: boolean | undefined
  holdUntil?: string | undefined
}): Promise<boolean> => {
  const deps = {
    sessionId: 'session-1',
    plane: withThreadSummaries({
      readInbox: async () => params.entries,
      readEvents: async () => ({ events: [...(params.childEvents ?? [])], next: undefined }),
      readSession: async () => ({ podParkedAt: params.parked === true ? PARK_AT : null }),
      currentLease: async () => ({
        lease: {
          sessionId: 'session-1',
          epoch: 0,
          holderHostId: null,
          wantsHolder: false,
          attempts: 0,
          retryAfter: null,
          holdUntil: params.holdUntil ?? null,
        },
        live: false,
      }),
      endTerminals: async () => 0,
    }),
    timers: { now: () => Date.parse(NOW) },
    commands: composeCommands([ping]),
    commandHandlers: params.knowsPing
      ? new Map([[ping.inboxKind, async () => ({ kind: 'done' as const })]])
      : new Map(),
  } as unknown as HeldSessionDeps
  return drainNeedsHolder({
    deps,
    record: preparedRecord({
      events: params.events ?? [],
      resumable: params.resumable === true,
    }),
    turnRunning: false,
  })
}

const setupStarted = (): RecordEventBody => ({
  type: 'workspace-step',
  step: EWorkspaceStep.Setup,
  state: EWorkspaceStepState.Started,
})

describe('drainNeedsHolder on a parked session', () => {
  it('keeps the holder for a setup script still in flight', async () => {
    const events = eventsOf([setupStarted()])
    expect(await needsHolder({ entries: [], knowsPing: true, events })).toBe(true)
  })

  it('hands the holder back while a setup script is in flight on a parked pod', async () => {
    const events = eventsOf([setupStarted()])
    expect(await needsHolder({ entries: [], knowsPing: true, events, parked: true })).toBe(false)
  })

  it('asks for a holder again for a message that reached a parked session', async () => {
    const entries = [entry({ inboxId: 6, kind: 'message' })]
    expect(await needsHolder({ entries, knowsPing: true, parked: true })).toBe(true)
  })
})

describe('drainNeedsHolder over a held lease', () => {
  it('keeps the holder for the start hold a press put on the lease', async () => {
    expect(
      await needsHolder({ entries: [], knowsPing: true, holdUntil: '2026-11-12T03:05:00.000Z' }),
    ).toBe(true)
  })

  it('hands the holder back once the start hold has passed', async () => {
    expect(
      await needsHolder({ entries: [], knowsPing: true, holdUntil: '2026-11-12T02:00:00.000Z' }),
    ).toBe(false)
  })
})

describe('drainNeedsHolder after a run failed', () => {
  const failedRun = (): RecordEvent[] =>
    eventsOf([
      { type: 'turn-started', turnId: 'turn-1', cause: ETurnCause.Input },
      { type: 'user-said', text: 'go', inboxId: 1 },
      {
        type: 'run-failed',
        failure: { kind: ERunFailureKind.RateLimited, message: 'usage limit reached' },
      },
    ])

  it('hands the holder back for a thread whose run failed', async () => {
    expect(
      await needsHolder({ entries: [], knowsPing: true, events: failedRun(), resumable: true }),
    ).toBe(false)
  })

  it('wants the holder for a retry of the failed run', async () => {
    expect(
      await needsHolder({
        entries: [entry({ inboxId: 2, kind: 'retry' })],
        knowsPing: true,
        events: failedRun(),
        resumable: true,
      }),
    ).toBe(true)
  })

  it('wants the holder for a message that arrives after the failure', async () => {
    expect(
      await needsHolder({
        entries: [entry({ inboxId: 2, kind: 'message' })],
        knowsPing: true,
        events: failedRun(),
        resumable: true,
      }),
    ).toBe(true)
  })
})

describe('drainNeedsHolder with commands', () => {
  it('does not want a holder for an inbox of only an unresolvable command', async () => {
    const entries = [entry({ inboxId: 1, kind: 'command:ghost' })]
    expect(await needsHolder({ entries, knowsPing: true })).toBe(false)
  })

  it('wants a holder for a known command kind this holder has no handler for', async () => {
    const entries = [entry({ inboxId: 1, kind: ping.inboxKind })]
    expect(await needsHolder({ entries, knowsPing: false })).toBe(true)
  })

  it('wants a holder for a command this holder resolves', async () => {
    const entries = [entry({ inboxId: 1, kind: ping.inboxKind })]
    expect(await needsHolder({ entries, knowsPing: true })).toBe(true)
  })

  it('wants a holder for a message beside an unresolvable command', async () => {
    const entries = [
      entry({ inboxId: 1, kind: 'command:ghost' }),
      entry({ inboxId: 2, kind: 'message' }),
    ]
    expect(await needsHolder({ entries, knowsPing: true })).toBe(true)
  })
})

describe('outcomeCommandPending, which a drain hands to the next holder', () => {
  const consumedRotate = (): RecordEventBody[] => [
    {
      type: 'input-posted',
      inboxId: 9,
      kind: 'command:rotate',
      postedAt: '2026-11-12T03:00:00.000Z',
    },
    { type: 'input-consumed', inboxId: 9, consumed: EInputConsumed.Command },
  ]

  const pending = (params: {
    bodies: readonly RecordEventBody[]
    kind: string
  }): Promise<boolean> =>
    outcomeCommandPending({
      unfinished: unfinishedCommandIdsOfState(
        foldHostState({ state: initialHostState, events: eventsOf(params.bodies) }),
      ),
      kindOf: async () => params.kind,
    })

  it('is pending while a consumed command owes its outcome', async () => {
    expect(await pending({ bodies: consumedRotate(), kind: 'command:rotate' })).toBe(true)
  })

  it('is pending when only the inbox names the consumed command', async () => {
    const bodies = consumedRotate().filter((body) => body.type !== 'input-posted')
    expect(await pending({ bodies, kind: 'command:rotate' })).toBe(true)
  })

  it('is not pending for a consumed command that owes no outcome', async () => {
    const bodies = consumedRotate().filter((body) => body.type !== 'input-posted')
    expect(await pending({ bodies, kind: 'command:subscribe' })).toBe(false)
  })

  it('is not pending once the outcome landed', async () => {
    const bodies = [...consumedRotate(), { type: 'rotated' as const, handoff: 'brief' }]
    expect(await pending({ bodies, kind: 'command:rotate' })).toBe(false)
  })
})

describe('drainNeedsHolder over the pending log', () => {
  it('wants a holder for a staged notice with no operator message', async () => {
    const events = eventsOf([
      {
        type: 'input-posted',
        inboxId: 7,
        kind: 'event',
        postedAt: '2026-11-12T03:00:00.000Z',
        event: {
          type: 'sandbox-setup-reported',
          text: 'setup finished after 1.2s',
          failed: false,
          phase: ESetupPhase.Finished,
        },
      },
    ])
    expect(await needsHolder({ entries: [], knowsPing: true, events })).toBe(true)
  })

  it('wants a holder for a message posted in the log with no staging row', async () => {
    const events = eventsOf([posted()])
    expect(await needsHolder({ entries: [], knowsPing: true, events })).toBe(true)
  })

  it('wants a holder while a background shell has no ending', async () => {
    const events = eventsOf([
      { type: 'background-shell-started', shellId: 'shell-1', command: 'sh wait.sh' },
    ])
    expect(await needsHolder({ entries: [], knowsPing: true, events })).toBe(true)
  })

  it('does not want a holder once the background shell ended', async () => {
    const events = eventsOf([
      { type: 'background-shell-started', shellId: 'shell-1', command: 'sh wait.sh' },
      {
        type: 'background-shell-ended',
        shellId: 'shell-1',
        command: 'sh wait.sh',
        status: EShellStatus.Exited,
        exitCode: 0,
        output: '',
        droppedCharacters: 0,
        remainingCharacters: 0,
      },
    ])
    expect(await needsHolder({ entries: [], knowsPing: true, events })).toBe(false)
  })

  it('does not want a holder once the log has said its only message', async () => {
    const events = eventsOf([posted(), { type: 'user-said', text: 'm4', inboxId: 4 }])
    expect(await needsHolder({ entries: [], knowsPing: true, events })).toBe(false)
  })
})

const CHILD = toThreadId('thr_child')

const spawnedChild = (): RecordEventBody => ({
  type: 'agent-spawned',
  agentId: CHILD,
  agentType: 'builder',
  intent: 'takeover',
  mode: EAgentStart.Fresh,
})

const childEventsOf = (bodies: readonly RecordEventBody[]): RecordEvent[] =>
  chainEvents({
    threadId: CHILD,
    runId: RUN,
    epoch: 1,
    at: '2026-11-12T03:00:00.000Z',
    bodies,
  })

describe('drainNeedsHolder over the children a takeover left open', () => {
  it('wants a holder for a child whose last turn finished without an ending', async () => {
    const events = eventsOf([spawnedChild()])
    const childEvents = childEventsOf([
      { type: 'user-said', text: 'go' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'done' }] },
    ])
    expect(await needsHolder({ entries: [], knowsPing: true, events, childEvents })).toBe(true)
  })

  it('does not want a holder for a child that never started its turn', async () => {
    const events = eventsOf([spawnedChild()])
    const childEvents = childEventsOf([
      { type: 'worktree-entered', path: '/work/tree', branch: 'dennis/tree', adopted: false },
    ])
    expect(await needsHolder({ entries: [], knowsPing: true, events, childEvents })).toBe(false)
  })

  it('wants a holder for a child whose turn can still be resumed', async () => {
    const events = eventsOf([spawnedChild()])
    const childEvents = childEventsOf([{ type: 'user-said', text: 'go' }])
    expect(await needsHolder({ entries: [], knowsPing: true, events, childEvents })).toBe(true)
  })

  it('wants a holder for a child whose thread cannot be read', async () => {
    const events = eventsOf([spawnedChild()])
    const deps = {
      sessionId: 'session-1',
      plane: withThreadSummaries({
        readInbox: async () => [],
        readEvents: async () => {
          throw new Error('thread missing')
        },
      }),
      commands: composeCommands([ping]),
      commandHandlers: new Map(),
    } as unknown as HeldSessionDeps
    expect(
      await drainNeedsHolder({
        deps,
        record: preparedRecord({ events: events }),
        turnRunning: false,
      }),
    ).toBe(true)
  })
})

const endedChild = (): RecordEventBody => ({
  type: 'agent-ended',
  agentId: CHILD,
  agentType: 'builder',
  intent: 'takeover',
  status: EAgentStatus.Finished,
  prose: 'done',
  turns: 1,
  toolCalls: 0,
})

const targeted = (params: { inboxId: number }): InboxEntry => ({
  ...entry({ inboxId: params.inboxId, kind: 'message' }),
  threadId: CHILD,
})

const needsHolderOverEndedChild = (params: {
  childEvents: readonly RecordEvent[]
  rows: readonly InboxEntry[]
}): Promise<boolean> => {
  const deps = {
    sessionId: 'session-1',
    plane: withThreadSummaries({
      readInbox: async (read: { forThread: string | null }) =>
        read.forThread === null ? [] : [...params.rows],
      readEvents: async () => ({ events: [...params.childEvents], next: undefined }),
      readSession: async () => ({ podParkedAt: null }),
      currentLease: async () => ({
        lease: {
          sessionId: 'session-1',
          epoch: 0,
          holderHostId: null,
          wantsHolder: false,
          attempts: 0,
          retryAfter: null,
          holdUntil: null,
        },
        live: false,
      }),
      endTerminals: async () => 0,
    }),
    timers: { now: () => Date.parse(NOW) },
    commands: composeCommands([ping]),
    commandHandlers: new Map(),
  } as unknown as HeldSessionDeps
  return drainNeedsHolder({
    deps,
    record: preparedRecord({ events: eventsOf([spawnedChild(), endedChild()]) }),
    turnRunning: false,
  })
}

describe('drainNeedsHolder over a child the parent already ended', () => {
  it('wants a holder for a targeted row that ended child has not drained', async () => {
    const childEvents = childEventsOf([
      { type: 'user-said', text: 'go' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'done' }] },
    ])
    expect(await needsHolderOverEndedChild({ childEvents, rows: [targeted({ inboxId: 7 })] })).toBe(
      true,
    )
  })

  it('wants a holder for a staged row that ended child has not said yet', async () => {
    const childEvents = childEventsOf([
      { type: 'user-said', text: 'go' },
      { type: 'assistant-said', parts: [{ type: 'text', text: 'done' }] },
      {
        type: 'input-posted',
        inboxId: 7,
        kind: 'message',
        postedAt: new Date().toISOString(),
        text: 'late',
      },
    ])
    expect(await needsHolderOverEndedChild({ childEvents, rows: [] })).toBe(true)
  })

  it('does not want a holder for a targeted row whose child thread has nothing', async () => {
    expect(
      await needsHolderOverEndedChild({ childEvents: [], rows: [targeted({ inboxId: 7 })] }),
    ).toBe(false)
  })
})
