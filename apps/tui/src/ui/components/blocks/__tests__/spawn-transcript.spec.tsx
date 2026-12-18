import { describe, expect, it } from 'bun:test'

import { EAgentStatus, recordEventSchema, type Event } from '@dltech/atlas-core'
import { spawnItemsOf, type SpawnItem } from '@dltech/atlas-client/transcript'
import { called, clocked, result, said } from '@dltech/atlas-client/transcript-tool-fixture'

import { deriveTranscript } from '../../../../store'
import { Transcript } from '../../transcript'
import { DOCK_KEY } from '../spawn-entries'
import { frameOf } from '../../../__tests__/transcript-fixture'

const AT = '2026-08-26T12:00:00.000Z'

const NOW = Date.parse(AT) + 18_000

const CWD = '/Users/dennis/Developer/atlas'

let seq = 0

const rawEvent = (body: Record<string, unknown>): Event => {
  seq += 1
  return recordEventSchema.parse({
    id: `evt_${seq}`,
    seq,
    threadId: 'thr_main',
    runId: 'run_1',
    depth: 0,
    at: AT,
    epoch: 0,
    prevHash: '0'.repeat(64),
    ...body,
  }) as Event
}

const spawned = (agentId: string, intent: string, group?: string): Event =>
  rawEvent({
    type: 'agent-spawned',
    agentId,
    agentType: 'builder',
    intent,
    mode: 'fresh',
    ...(group === undefined ? {} : { group }),
  })

const spawnCall = (agentId: string, intent: string, n: number): Event[] =>
  clocked([
    {
      draft: called({ n, name: 'agent_spawn', input: { agentType: 'builder', intent } }),
      at: AT,
    },
    {
      draft: result({ n, name: 'agent_spawn', output: { agentId, intent, agentType: 'builder' } }),
      at: AT,
    },
  ])

const ended = (agentId: string, intent: string, prose: string): Event =>
  rawEvent({
    type: 'agent-ended',
    agentId,
    agentType: 'builder',
    intent,
    status: EAgentStatus.Finished,
    prose,
    turns: 1,
    toolCalls: 3,
  })

const spawnLog = (): Event[] => [
  spawned('thr_child', 'Move ubuntu-latest jobs to runbox'),
  ...clocked([{ draft: said('Spinning up a builder.'), at: AT }]),
  ...spawnCall('thr_child', 'Move ubuntu-latest jobs to runbox', 1),
]

describe('a spawn in the transcript', () => {
  it('renders the agent_spawn call as an ordinary "Spawned" tool row', async () => {
    const events = spawnLog()
    const model = deriveTranscript({ events, signals: [] })
    const spawns = spawnItemsOf({ events })

    const frame = await frameOf(
      <Transcript model={model} width={100} now={NOW} cwd={CWD} spawns={spawns} />,
      100,
    )

    expect(frame).toContain('Spawned')
  })

  it('shows a just-finished spawn in the dock with its elapsed and files', async () => {
    const events = [
      ...spawnLog(),
      rawEvent({
        type: 'agent-ended',
        agentId: 'thr_child',
        agentType: 'builder',
        intent: 'Move ubuntu-latest jobs to runbox',
        status: EAgentStatus.Finished,
        prose: 'Moved 27 jobs',
        turns: 1,
        toolCalls: 3,
        filesChanged: { count: 11, added: 58, removed: 60 },
      }),
    ]
    const model = deriveTranscript({ events, signals: [] })
    const spawns = spawnItemsOf({ events })

    const frame = await frameOf(
      <Transcript
        model={model}
        width={100}
        now={NOW}
        cwd={CWD}
        spawns={spawns}
        docked={spawns}
        landedIds={new Set()}
        spawnOpen={new Map([['spawn-dock', true]])}
      />,
      100,
    )

    expect(frame).toContain('Move ubuntu-latest jobs to runbox')
    expect(frame).toContain('1 done')
    expect(frame).toContain('11 files')
    expect(frame).toContain('+58')
  })
})

const landedLog = (): Event[] => [
  spawned('thr_a', 'read the tracing tree', 'step-1'),
  spawned('thr_b', 'inventory the client', 'step-1'),
  ...spawnCall('thr_a', 'read the tracing tree', 1),
  ...spawnCall('thr_b', 'inventory the client', 2),
  ended('thr_a', 'read the tracing tree', 'traced it'),
  ended('thr_b', 'inventory the client', 'inventoried it'),
]

describe('a landed sub-agent', () => {
  it('renders its ending as an open spawn group instead of the notice rows', async () => {
    const events = landedLog()
    const model = deriveTranscript({ events, signals: [] })
    const spawns = spawnItemsOf({ events })

    const frame = await frameOf(
      <Transcript
        model={model}
        width={100}
        now={NOW}
        cwd={CWD}
        spawns={spawns}
        docked={[]}
        landedIds={new Set(['thr_a', 'thr_b'])}
      />,
      100,
    )

    expect(frame).toContain('2 sub-agents')
    expect(frame).toContain('read the tracing tree')
    expect(frame).toContain('inventory the client')
    expect(frame).not.toContain('finished after')
  })
})

const dockItems = (): SpawnItem[] => [
  {
    id: 'evt_a',
    agentId: 'thr_a',
    agentType: 'builder',
    intent: 'read the tracing tree',
    status: EAgentStatus.Running,
    at: AT,
  },
  {
    id: 'evt_b',
    agentId: 'thr_b',
    agentType: 'researcher',
    intent: 'inventory the client',
    status: EAgentStatus.Running,
    at: AT,
  },
  {
    id: 'evt_c',
    agentId: 'thr_c',
    agentType: 'explore',
    intent: 'move the jobs',
    status: EAgentStatus.Finished,
    at: AT,
    endedAt: AT,
  },
  {
    id: 'evt_d',
    agentId: 'thr_d',
    agentType: 'explore',
    intent: 'audit the tree',
    status: EAgentStatus.Finished,
    at: AT,
    endedAt: AT,
  },
]

describe('the spawn dock', () => {
  it('renders 2 running + 2 just-finished members as an open group', async () => {
    const model = deriveTranscript({ events: [], signals: [] })
    const docked = dockItems()
    const frame = await frameOf(
      <Transcript
        model={model}
        width={100}
        now={NOW}
        cwd={CWD}
        spawns={docked}
        docked={docked}
        landedIds={new Set()}
      />,
      100,
    )

    expect(frame).toContain('4 sub-agents')
    expect(frame).toContain('2 running, 2 done')
    expect(frame).toContain('read the tracing tree')
    expect(frame).toContain('audit the tree')
  })

  it('keeps the dock group closed when the operator toggles it shut', async () => {
    const model = deriveTranscript({ events: [], signals: [] })
    const docked = dockItems()
    const frame = await frameOf(
      <Transcript
        model={model}
        width={100}
        now={NOW}
        cwd={CWD}
        spawns={docked}
        docked={docked}
        landedIds={new Set()}
        spawnOpen={new Map([[DOCK_KEY, false]])}
        onToggleSpawn={() => undefined}
      />,
      100,
    )

    expect(frame).toContain('4 sub-agents')
    expect(frame).not.toContain('read the tracing tree')
  })
})
