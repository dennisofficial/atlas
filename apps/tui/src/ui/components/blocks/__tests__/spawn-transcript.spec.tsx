import { describe, expect, it } from 'bun:test'

import { EAgentStatus, recordEventSchema, type Event } from '@dltech/atlas-core'
import { spawnItemsOf, type SpawnItem } from '@dltech/atlas-client/transcript'
import { called, clocked, result, said } from '@dltech/atlas-client/transcript-tool-fixture'

import { deriveTranscript } from '../../../../store'
import { Transcript } from '../../transcript'
import { spawnDisplayEntriesOf } from '../spawn-entries'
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

const spawned = (): Event =>
  rawEvent({
    type: 'agent-spawned',
    agentId: 'thr_child',
    agentType: 'builder',
    intent: 'Move ubuntu-latest jobs to runbox',
    mode: 'fresh',
  })

const spawnLog = (): Event[] => [
  spawned(),
  ...clocked([
    { draft: said('Spinning up a builder.'), at: AT },
    {
      draft: called({
        n: 1,
        name: 'agent_spawn',
        input: { agentType: 'builder', intent: 'Move ubuntu-latest jobs to runbox' },
      }),
      at: AT,
    },
    {
      draft: result({
        n: 1,
        name: 'agent_spawn',
        output: {
          agentId: 'thr_child',
          agentType: 'builder',
          intent: 'Move ubuntu-latest jobs to runbox',
        },
      }),
      at: AT,
    },
  ]),
]

describe('a spawn in the transcript', () => {
  it('renders a spawn row instead of a "Spawned" tool row', async () => {
    const events = spawnLog()
    const model = deriveTranscript({ events, signals: [] })
    const spawns = spawnItemsOf({ events })

    const frame = await frameOf(
      <Transcript model={model} width={100} now={NOW} cwd={CWD} spawns={spawns} />,
      100,
    )

    expect(frame).toContain('Move ubuntu-latest jobs to runbox')
    expect(frame).toContain('builder')
    expect(frame).not.toContain('Spawned')
  })

  it('shows a finished spawn with its elapsed time', async () => {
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
      <Transcript model={model} width={100} now={NOW} cwd={CWD} spawns={spawns} />,
      100,
    )

    expect(frame).toContain('11 files')
    expect(frame).toContain('+58')
  })
})

const groupItems = (): SpawnItem[] => [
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
]

describe('a spawn group override', () => {
  it('survives a remount because the override lives above the block', async () => {
    const spawns = groupItems()
    const model = deriveTranscript({ events: [], signals: [] })
    const display = spawnDisplayEntriesOf({ entries: model.entries, spawns })[0]
    const key = display?.key ?? ''
    const open = new Map<string, boolean>([[key, false]])

    const controlled = (): React.ReactNode => (
      <Transcript
        model={model}
        width={100}
        now={NOW}
        cwd={CWD}
        spawns={spawns}
        spawnOpen={open}
        onToggleSpawn={() => undefined}
      />
    )

    const openByDefault = await frameOf(
      <Transcript model={model} width={100} now={NOW} cwd={CWD} spawns={spawns} />,
      100,
    )
    expect(openByDefault).toContain('read the tracing tree')

    const first = await frameOf(controlled(), 100)
    expect(first).toContain('2 sub-agents')
    expect(first).not.toContain('read the tracing tree')

    const second = await frameOf(controlled(), 100)
    expect(second).toContain('2 sub-agents')
    expect(second).not.toContain('read the tracing tree')
  }, 30_000)
})
