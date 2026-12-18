import { describe, expect, it } from 'bun:test'

import { ESessionConnection, type SessionSnapshot } from '@dltech/atlas-client/stream'
import { createTranscriptFold } from '@dltech/atlas-client/transcript'
import { EAgentStatus, ESessionStatus, SANDBOX_WAKE_REASON } from '@dltech/atlas-core'

import { EMessageAuthor, ERowKind, type ThreadRow } from '../../rows'
import { groupedSpawnRowsOf } from '../../spawn-groups'
import { eventSchema } from '../registered-plugins'
import { createThreadDurable, durableThreadOf, threadModelOf, viewOf } from '../rows'

const envelope = (seq: number) => ({
  id: `evt_${seq}`,
  seq,
  threadId: 'thr_1',
  runId: 'run_1',
  depth: 0,
  at: `2026-11-08T20:00:0${seq}.000Z`,
  epoch: 0,
  prevHash: '0'.repeat(64),
})

const snapshotOf = (raw: readonly unknown[]): SessionSnapshot => ({
  events: raw.map((event) => eventSchema.parse(event)),
  foldable: raw.map((event) => eventSchema.parse(event)),
  quickStops: [],
  pending: { pending: [] },
  cursor: undefined,
  status: undefined,
  overlay: undefined,
  prompts: [],
  shells: {},
  toolOutputs: new Map(),
  connection: ESessionConnection.Live,
  error: undefined,
  skipped: 0,
  writerAhead: false,
  fromCache: false,
})

const said = { ...envelope(1), type: 'user-said', text: 'hello there' }

const answered = {
  ...envelope(2),
  type: 'assistant-said',
  parts: [{ type: 'text', text: 'on it' }],
}

const parked = {
  ...envelope(3),
  type: 'tool-parked',
  callId: 'call_1',
  name: 'operator_input',
  request: { kind: 'input', prompt: 'Paste the login code' },
}

const requestAnswered = {
  ...envelope(4),
  type: 'tool-result',
  callId: 'call_1',
  name: 'operator_input',
  output: { outcome: 'delivered', path: '/x', bytes: 4 },
}

const durableOf = (snapshot: SessionSnapshot) =>
  durableThreadOf({ snapshot, fold: createTranscriptFold() })

const modelOf = (snapshot: SessionSnapshot) => {
  const durable = durableOf(snapshot)
  return threadModelOf({
    durable,
    overlay: snapshot.overlay,
    events: snapshot.events,
    toolOutputs: snapshot.toolOutputs,
  })
}

const viewAt = (args: { snapshot: SessionSnapshot; previous?: readonly ThreadRow[] }) =>
  viewOf({
    durable: durableOf(args.snapshot),
    model: modelOf(args.snapshot),
    snapshot: args.snapshot,
    previous: args.previous,
  })

describe('viewOf', () => {
  it('keeps the session busy but opens no turn while a command such as summarise runs', () => {
    const snapshot: SessionSnapshot = {
      ...snapshotOf([said, answered]),
      status: {
        state: ESessionStatus.RunningCommand,
        reason: 'summarise',
        since: '2026-11-08T20:00:05.000Z',
        lease: { epoch: 1, holderHostId: 1, live: true },
      },
    }
    const view = viewAt({ snapshot })
    expect({ working: view.working, turnRunning: view.turnRunning }).toEqual({
      working: true,
      turnRunning: false,
    })
  })

  it('marks the view waking only while the host waits on a sandbox wake', () => {
    const lease = { epoch: 1, holderHostId: 1, live: true }
    const waking: SessionSnapshot = {
      ...snapshotOf([said]),
      status: { state: ESessionStatus.WaitingForSandbox, reason: SANDBOX_WAKE_REASON, lease },
    }
    const thinking: SessionSnapshot = {
      ...snapshotOf([said]),
      status: { state: ESessionStatus.Thinking, lease },
    }
    expect(viewAt({ snapshot: waking })).toMatchObject({ waking: true, turnRunning: true })
    expect(viewAt({ snapshot: thinking })).toMatchObject({ waking: false, turnRunning: true })
  })

  it('turns a page into message rows in order', () => {
    const rows = viewAt({ snapshot: snapshotOf([said, answered]) }).rows
    expect(rows.map((row) => row.kind)).toEqual([ERowKind.Message, ERowKind.Message])
    expect(rows.map((row) => (row.kind === ERowKind.Message ? row.author : null))).toEqual([
      EMessageAuthor.You,
      EMessageAuthor.Atlas,
    ])
  })

  it('renders the rest of a page whose plugin body carries no row', () => {
    const ready = { ...envelope(2), type: 'service-ready', serviceId: 'svc-1' }
    const rows = viewAt({ snapshot: snapshotOf([said, ready]) }).rows
    expect(rows).toHaveLength(1)
    expect(rows[0]?.kind).toBe(ERowKind.Message)
  })

  it('draws no transcript row for a request that is still parked', () => {
    expect(viewAt({ snapshot: snapshotOf([parked]) }).rows).toEqual([])
  })

  it('draws the operator answer as a notice row once the call settles', () => {
    const rows = viewAt({ snapshot: snapshotOf([parked, requestAnswered]) }).rows

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      kind: ERowKind.Notice,
      title: 'The operator answered',
      body: 'Paste the login code',
    })
  })

  it('stays empty for an empty snapshot', () => {
    expect(viewAt({ snapshot: snapshotOf([]) }).rows).toEqual([])
  })
})

describe('viewOf across commits', () => {
  it('keeps every row when nothing in the snapshot moved', () => {
    const snapshot = snapshotOf([said, answered])
    const first = viewAt({ snapshot })

    const again = viewAt({ snapshot, previous: first.rows })

    expect(again.rows).toBe(first.rows)
  })

  it('re-uses the durable part when only the overlay moved', () => {
    const snapshot = snapshotOf([said, answered])
    const durableOf = createThreadDurable(createTranscriptFold())
    const first = durableOf({ snapshot })
    const overlaid: SessionSnapshot = {
      ...snapshot,
      overlay: {
        key: { runId: 'run_1', step: 1, attempt: 0 },
        afterSeq: 2,
        blocks: [],
        ended: false,
      },
    }

    expect(durableOf({ snapshot: overlaid })).toBe(first)
  })

  it('holds the identity of a row that a new event left untouched', () => {
    const first = viewAt({ snapshot: snapshotOf([said]) })
    const grown = snapshotOf([said, answered])

    const next = viewAt({ snapshot: grown, previous: first.rows })

    expect(next.rows).toHaveLength(2)
    expect(next.rows[0]).toBe(first.rows[0])
    expect(next.rows[1]).not.toBe(first.rows[0])
  })

  it('takes the new row when its text moved', () => {
    const first = viewAt({ snapshot: snapshotOf([said]) })
    const corrected = snapshotOf([{ ...said, text: 'hello again' }])

    const next = viewAt({ snapshot: corrected, previous: first.rows })

    expect(next.rows[0]).not.toBe(first.rows[0])
  })
})

const spawned = {
  ...envelope(3),
  type: 'agent-spawned',
  agentId: 'thr_child',
  agentType: 'explore',
  intent: 'vault audit',
  mode: 'fresh',
}

const childEnded = {
  ...envelope(5),
  type: 'agent-ended',
  agentId: 'thr_child',
  agentType: 'explore',
  intent: 'vault audit',
  status: 'finished',
  prose: 'Found 3 issues',
  turns: 1,
  toolCalls: 2,
}

describe('viewOf for a sub-agent spawn', () => {
  it('keeps a running sub-agent in the dock rather than the log', () => {
    const view = viewAt({ snapshot: snapshotOf([said, answered, spawned]) })
    expect(view.rows.map((row) => row.kind)).toEqual([ERowKind.Message, ERowKind.Message])
    expect(view.docked).toHaveLength(1)
    expect(view.docked[0]).toMatchObject({
      agentId: 'thr_child',
      agentType: 'explore',
      intent: 'vault audit',
      status: EAgentStatus.Running,
    })
  })

  it('lands a sub-agent with its result as soon as its ending arrives', () => {
    const view = viewAt({ snapshot: snapshotOf([said, answered, spawned, childEnded]) })
    expect(view.docked).toEqual([])
    const spawn = view.rows.find((row) => row.kind === ERowKind.Spawn)
    expect(spawn).toMatchObject({
      kind: ERowKind.Spawn,
      agentId: 'thr_child',
      status: EAgentStatus.Finished,
      result: 'Found 3 issues',
      endedAt: '2026-11-08T20:00:05.000Z',
    })
  })

  it('lands a held sub-agent that ended without a report yet', () => {
    const held = { ...childEnded, id: 'evt_6', seq: 6, held: true, prose: '' }
    const view = viewAt({ snapshot: snapshotOf([said, answered, spawned, held]) })
    expect(view.docked).toEqual([])
    expect(view.rows.some((row) => row.kind === ERowKind.Spawn)).toBe(true)
  })

  it('keeps a docked sub-agent docked across a clock tick', () => {
    const snapshot = snapshotOf([said, answered, spawned])
    const first = viewAt({ snapshot })
    const ticked = viewAt({ snapshot, previous: first.rows })

    expect(ticked.docked.map((item) => item.agentId)).toEqual(['thr_child'])
    expect(ticked.docked[0]?.status).toBe(EAgentStatus.Running)
  })

  it('places a landed sub-agent at its ending when the ending row was not relayed', () => {
    const snapshot = snapshotOf([
      said,
      { ...envelope(2), type: 'turn-started', turnId: 'turn_1', cause: 'input' },
      spawned,
      { ...childEnded, id: 'evt_4', seq: 4, at: '2026-11-08T20:00:04.000Z', relayed: false },
      { ...envelope(5), type: 'turn-ended', turnId: 'turn_1', outcome: 'completed', by: 'agent' },
      { ...envelope(6), type: 'turn-started', turnId: 'turn_2', cause: 'input' },
      {
        ...envelope(7),
        type: 'assistant-said',
        parts: [{ type: 'text', text: 'picked it up' }],
      },
    ])

    const view = viewAt({ snapshot })

    expect(view.docked).toEqual([])
    expect(view.rows.map((row) => row.kind)).toEqual([
      ERowKind.Message,
      ERowKind.Spawn,
      ERowKind.Message,
    ])
    expect(view.rows[1]).toMatchObject({
      kind: ERowKind.Spawn,
      agentId: 'thr_child',
      status: EAgentStatus.Finished,
      result: 'Found 3 issues',
    })
  })
})

describe('viewOf for a fleet that ends one member at a time', () => {
  const fleetSpawn = (seq: number, agentId: string) => ({
    ...envelope(seq),
    type: 'agent-spawned',
    agentId,
    agentType: 'explore',
    intent: 'vault audit',
    mode: 'fresh',
    group: 'step-1',
  })

  const fleetEnding = (args: { seq: number; agentId: string; held?: boolean }) => ({
    ...envelope(args.seq),
    type: 'agent-ended',
    agentId: args.agentId,
    agentType: 'explore',
    intent: 'vault audit',
    status: 'finished',
    prose: `${args.agentId} done`,
    turns: 1,
    toolCalls: 1,
    ...(args.held === true ? { held: true } : {}),
  })

  const reply = {
    ...envelope(5),
    type: 'assistant-said',
    parts: [{ type: 'text', text: 'picked it up' }],
  }

  const heldFleet = (): SessionSnapshot =>
    snapshotOf([
      said,
      fleetSpawn(2, 'thr_a'),
      fleetSpawn(3, 'thr_b'),
      fleetEnding({ seq: 4, agentId: 'thr_a', held: true }),
      reply,
      fleetEnding({ seq: 6, agentId: 'thr_b' }),
    ])

  it('keeps a held member card at its own ending, above the reply it outlived', () => {
    const view = viewAt({ snapshot: heldFleet() })

    expect(view.rows.map((row) => (row.kind === ERowKind.Spawn ? row.agentId : row.kind))).toEqual([
      ERowKind.Message,
      'thr_a',
      ERowKind.Message,
      'thr_b',
    ])
  })

  it('leaves the two cards apart, one on each side of the reply', () => {
    const view = viewAt({ snapshot: heldFleet() })
    const groups = groupedSpawnRowsOf({ rows: view.rows, overrideOf: () => undefined }).filter(
      (row) => row.kind === ERowKind.SpawnGroup,
    )

    expect(groups).toHaveLength(2)
    expect(
      groups.flatMap((group) =>
        group.members.flatMap((member) => (member.kind === ERowKind.Spawn ? [member.agentId] : [])),
      ),
    ).toEqual(['thr_a', 'thr_b'])
  })
})
