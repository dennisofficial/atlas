import { describe, expect, it } from 'bun:test'

import {
  ECallState,
  EEntryKind,
  EShellTone,
  type SpawnItem,
  type ToolCall,
  type ToolRun,
  type TranscriptEntry,
  workSummaryOf,
} from '@dltech/atlas-client/transcript'
import { EAgentStatus, EPodPowerPhase, ESandboxWakeState } from '@dltech/atlas-core'

import { ERowKind, type ThreadRow, type WorkRow, rowsOf } from '../rows'
import { stepsOf } from '../work-rows'
import { sampleEntryOf } from './entry-samples'
import { call, idsOf, stamp } from './fold-fixtures'

const thought = (key: string, extra: { text?: string; streaming?: boolean } = {}) => ({
  ...sampleEntryOf[EEntryKind.ModelThought],
  key,
  ...extra,
})

const runOf = (key: string, calls: readonly ToolCall[]): ToolRun => ({
  key,
  openedBy: 'call_1' as ToolRun['openedBy'],
  calls,
})

const tools = (key: string, calls: readonly ToolCall[], streaming = false): TranscriptEntry => ({
  ...sampleEntryOf[EEntryKind.ToolsRan],
  key,
  streaming,
  run: runOf(key, calls),
})

const said = (key: string): TranscriptEntry => ({
  ...sampleEntryOf[EEntryKind.OperatorSaid],
  key,
})

const read = (from: number, to: number | null = from + 1): ToolCall =>
  call({
    name: 'read',
    callId: `call_${from}` as ToolCall['callId'],
    at: stamp(from),
    settledAt: to === null ? null : stamp(to),
  })

const click = (id: string): ToolCall =>
  call({
    name: 'browser',
    callId: id as ToolCall['callId'],
    input: { action: 'click', tabId: 'tab_1' },
    output: { ok: true, message: 'Clicked', tabId: 'tab_1', host: 'byatlas.io' },
  })

const spawn = (extra: Partial<SpawnItem> = {}): SpawnItem => ({
  id: 'evt_spawn',
  agentId: 'thr_child',
  agentType: 'explore',
  intent: 'audit',
  status: EAgentStatus.Finished,
  at: stamp(1),
  endedAt: stamp(10),
  ...extra,
})

const spawnCall = (agentId: string): ToolCall =>
  call({
    name: 'agent_spawn',
    callId: `call_${agentId}` as ToolCall['callId'],
    input: { agentType: 'teammate', intent: 'audit', brief: 'Audit' },
    output: { agentId },
  })

const rowsNow = (entries: readonly TranscriptEntry[], working = false): ThreadRow[] =>
  rowsOf({ entries, working })

const workOf = (row: ThreadRow | undefined): WorkRow => {
  if (row?.kind !== ERowKind.Work) throw new Error('expected a work row')
  return row
}

describe('one work row', () => {
  it('holds every thought and run with the last start, the last end and no duration yet', () => {
    const calls = [read(2, 9), read(3, 4)]
    const rows = rowsNow([thought('t1'), tools('r1', calls), tools('r2', [read(5, 6)])])
    const items: WorkRow['items'] = [
      {
        kind: EEntryKind.ModelThought,
        id: 't1',
        text: 'thinking',
        streaming: false,
        stopped: false,
      },
      { kind: EEntryKind.ToolsRan, id: 'r1', run: runOf('r1', calls), streaming: false },
      { kind: EEntryKind.ToolsRan, id: 'r2', run: runOf('r2', [read(5, 6)]), streaming: false },
    ]
    expect(rows).toStrictEqual([
      {
        kind: ERowKind.Work,
        id: 'work:t1',
        items,
        summary: workSummaryOf(stepsOf(items)),
        running: false,
        durationMs: undefined,
        startedAt: stamp(3),
        endedAt: stamp(9),
      },
    ])
  })

  it('keeps going across a blank thought', () => {
    const rows = rowsNow([tools('r1', [read(1)]), thought('t1', { text: ' ' }), thought('t2')])
    expect(workOf(rows[0]).items.map((item) => item.id)).toEqual(['r1', 't2'])
    expect(rows).toHaveLength(1)
  })

  it('draws nothing for a blank thought alone', () => {
    expect(rowsNow([thought('t1', { text: ' ' })])).toEqual([])
  })

  it('runs while a thought, a run or a run without calls still streams', () => {
    const settled = thought('t0')
    expect(workOf(rowsNow([thought('t1', { streaming: true }), settled])[0]).running).toBe(true)
    expect(workOf(rowsNow([tools('r1', [read(1, null)], true), settled])[0]).running).toBe(true)
    expect(workOf(rowsNow([tools('r1', [], true), settled])[0]).running).toBe(true)
    expect(workOf(rowsNow([tools('r1', [])])[0]).running).toBe(false)
  })

  it('keeps a run that has no calls yet as an item', () => {
    expect(workOf(rowsNow([tools('r1', [], true)])[0]).items).toStrictEqual([
      { kind: EEntryKind.ToolsRan, id: 'r1', run: runOf('r1', []), streaming: true },
    ])
  })

  it('takes its end and its duration from the turn and stops running', () => {
    const ended = { ...sampleEntryOf[EEntryKind.TurnEnded], endedAt: stamp(30), durationMs: 9000 }
    const rows = rowsNow([tools('r1', [read(1, 2)], true), ended, thought('t2')])
    expect(rows[0]).toMatchObject({ running: false, durationMs: 9000, endedAt: stamp(30) })
    expect(rows[1]).toMatchObject({ id: 'work:t2', durationMs: undefined, endedAt: undefined })
  })

  it('ignores a turn that ended without work', () => {
    const rows = rowsNow([said('u1'), sampleEntryOf[EEntryKind.TurnEnded], thought('t1')])
    expect(idsOf(rows)).toEqual(['u1', 'work:t1'])
    expect(workOf(rows[1]).durationMs).toBeUndefined()
  })
})

describe('a run split by browser calls', () => {
  it('numbers the work after the first part and names the card by its first call', () => {
    const calls = [read(1), click('call_a'), read(3), click('call_b'), read(5)]
    expect(idsOf(rowsNow([tools('r1', calls)]))).toEqual([
      'work:r1',
      'browser:call_a',
      'work:r1#1',
      'browser:call_b',
      'work:r1#2',
    ])
  })

  it('gives the run its own id when a browser card comes first', () => {
    expect(idsOf(rowsNow([tools('r1', [click('call_a'), read(3)])]))).toEqual([
      'browser:call_a',
      'work:r1',
    ])
  })

  it('stamps the card with the time of the last entry that has one', () => {
    const rows = rowsOf({
      entries: [said('u1'), tools('r1', [click('call_a')])],
      working: false,
      atOf: (id) => (id === 'u1' ? stamp(7) : undefined),
    })
    expect(rows[1]).toMatchObject({ kind: ERowKind.Browser, at: stamp(7) })
  })

  it('says a pending click waits while the turn works and stopped once it is over', () => {
    const pending = { ...click('call_a'), state: ECallState.Pending, output: null, settledAt: null }
    const rowIn = (working: boolean) => rowsNow([tools('r1', [pending])], working)[0]
    const labelled = (label: string) => ({ group: { actions: [{ label }] } })
    expect(rowIn(true)).toMatchObject(labelled('Waiting for the browser'))
    expect(rowIn(false)).toMatchObject(labelled('Did not finish'))
  })

  it('leaves out a part whose calls all became teammate rows', () => {
    const teammates = ['ses_a', 'ses_b'].map((agentId) =>
      spawn({ id: `evt_${agentId}`, agentId, agentType: 'teammate' }),
    )
    const rows = rowsOf({
      entries: [
        tools('r1', [spawnCall('ses_a'), click('call_a'), spawnCall('ses_b'), read(3)], true),
      ],
      working: true,
      spawns: teammates,
    })
    expect(idsOf(rows)).toEqual(['evt_ses_a', 'evt_ses_b', 'browser:call_a', 'work:r1'])
    const [item] = workOf(rows[3]).items
    if (item?.kind !== EEntryKind.ToolsRan) throw new Error('expected a tool run')
    expect(item.run.calls.map((made) => made.name)).toEqual(['read'])
  })
})

describe('the entries that end a work row', () => {
  const idsAround = (
    args: Omit<Parameters<typeof rowsOf>[0], 'entries' | 'working'>,
    entry: TranscriptEntry,
  ) => idsOf(rowsOf({ ...args, entries: [thought('t1'), entry, thought('t2')], working: false }))
  const shellEnded = { ...sampleEntryOf[EEntryKind.BackgroundShellEnded], key: 'shell-1' }
  const agentEnded = { ...sampleEntryOf[EEntryKind.AgentEnded], agentId: 'thr_child' }

  it('draws a landed shell between the work rows', () => {
    const shell = { id: 'shell:sh_1', command: 'bun test', tone: EShellTone.Done }
    const shells = { docked: [], landed: new Map([['shell-1', shell]]) }
    const around = (failed: boolean) => idsAround({ shells }, { ...shellEnded, failed })
    expect(around(true)).toEqual(['work:t1', 'shell:sh_1', 'work:t2'])
    expect(around(false)).toEqual(['work:t1', 'shell:sh_1', 'work:t2'])
  })

  it('splits the work at a clean shell ending with nothing to say, not at a failed one', () => {
    const blank = { ...shellEnded, text: '', output: '' }
    expect(idsAround({}, { ...blank, failed: false })).toEqual(['work:t1', 'work:t2'])
    expect(idsAround({}, { ...blank, failed: true })).toEqual(['work:t1'])
  })

  it('splits the work at a landed sub-agent, not at a docked one', () => {
    const around = (landedIds: ReadonlySet<string>) =>
      idsAround({ spawns: [spawn()], landedIds }, agentEnded)
    expect(around(new Set(['thr_child']))).toEqual(['work:t1', 'evt_spawn', 'work:t2'])
    expect(around(new Set())).toEqual(['work:t1'])
  })

  it('splits the work at a notice, not at one that draws no row', () => {
    const request = sampleEntryOf[EEntryKind.OperatorRequest]
    expect(idsAround({}, request)).toEqual(['work:t1', 'operator-request', 'work:t2'])
    expect(idsAround({}, { ...request, state: 'pending' })).toEqual(['work:t1'])
  })

  it('splits the work at a teammate report', () => {
    const report = { ...sampleEntryOf[EEntryKind.AgentReported], agentType: 'teammate' }
    expect(idsAround({}, report)).toEqual(['work:t1', 'agent-reported', 'work:t2'])
  })
})

describe('where a landed sub-agent without an ending entry goes', () => {
  const idsWith = (entries: readonly TranscriptEntry[], seconds: Record<string, number>) =>
    idsOf(
      rowsOf({
        entries,
        working: false,
        spawns: [spawn()],
        landedIds: new Set(['thr_child']),
        atOf: (id) => (seconds[id] === undefined ? undefined : stamp(seconds[id])),
      }),
    )

  it('goes below work that opened earlier, even when that work grew later', () => {
    const entries = [thought('t1'), thought('t2'), said('u1')]
    expect(idsWith(entries, { t1: 5, t2: 15, u1: 20 })).toEqual(['work:t1', 'evt_spawn', 'u1'])
  })

  it('reads the time of an entry without one from the entry above it', () => {
    const entries = [said('u1'), said('live'), said('u2')]
    expect(idsWith(entries, { u1: 5, u2: 20 })).toEqual(['u1', 'live', 'evt_spawn', 'u2'])
  })

  it('finds the time by the event id of a split entry key', () => {
    expect(idsWith([said('u1'), said('m1#0')], { u1: 5, m1: 20 })).toEqual([
      'u1',
      'evt_spawn',
      'm1#0',
    ])
  })
})

describe('the sandbox wake rows', () => {
  const waking = (key: string): TranscriptEntry => ({
    ...sampleEntryOf[EEntryKind.SandboxWake],
    key,
    state: ESandboxWakeState.Waking,
  })

  it('marks only the last wake as the latest and hands it the pod', () => {
    const pod = {
      phase: EPodPowerPhase.Starting,
      sandboxReason: undefined,
      agent37Status: undefined,
    }
    const rows = rowsOf({ entries: [waking('w1'), waking('w2'), said('u1')], working: true, pod })
    expect(rows).toMatchObject([
      { id: 'w1', wakeWaiting: { latest: false, pod } },
      { id: 'w2', wakeWaiting: { latest: true, pod } },
      { id: 'u1' },
    ])
  })
})
