import { describe, expect, it } from 'bun:test'
import React from 'react'

import { EAgentStatus } from '@dltech/atlas-core'
import { agentMembersOf, type SpawnItem } from '@dltech/atlas-client/transcript'

import { SpawnGroupBlock } from '../spawn-group-block'
import { SpawnRowBlock } from '../spawn-row-block'
import { frameOf } from '../../../__tests__/transcript-fixture'

const NOW = Date.parse('2026-10-22T10:00:59.000Z')

const at = (seconds: number): string => `2026-10-22T10:00:${String(seconds).padStart(2, '0')}.000Z`

const itemOf = (extra: Partial<SpawnItem> = {}): SpawnItem => ({
  id: 'evt_1',
  agentId: 'thr_child',
  agentType: 'builder',
  intent: 'Move ubuntu-latest jobs to runbox',
  status: EAgentStatus.Running,
  at: at(0),
  ...extra,
})

const row = (item: SpawnItem, width = 100): React.ReactNode => (
  <SpawnRowBlock item={item} cells={width} now={NOW} />
)

describe('the spawn row mounts', () => {
  it('draws a lone running spawn with its intent, agent type and elapsed', async () => {
    const frame = await frameOf(
      row(
        itemOf({
          intent: 'Move ubuntu-latest jobs to runbox',
          status: EAgentStatus.Finished,
          at: at(0),
          endedAt: at(18),
        }),
      ),
      100,
    )
    expect(frame).toContain('Move ubuntu-latest jobs to runbox')
    expect(frame).toContain('builder')
    expect(frame).toContain('18s')
  })

  it('shows files changed with diff inks on a settled row', async () => {
    const frame = await frameOf(
      row(
        itemOf({
          status: EAgentStatus.Finished,
          at: at(0),
          endedAt: at(18),
          files: { count: 11, added: 58, removed: 60 },
        }),
      ),
      120,
    )
    expect(frame).toContain('11 files')
    expect(frame).toContain('+58')
    expect(frame).toContain('\u221260')
  })

  it('shows files changed on a row that is still running', async () => {
    const frame = await frameOf(
      row(
        itemOf({
          status: EAgentStatus.Running,
          at: at(0),
          files: { count: 5, added: 22, removed: 9 },
        }),
      ),
      160,
    )
    expect(frame).toContain('5 files')
    expect(frame).toContain('+22')
  })

  it('draws no files span for a running row that has not edited yet', async () => {
    const frame = await frameOf(row(itemOf({ status: EAgentStatus.Running })), 120)
    expect(frame).not.toContain('files')
  })

  it('shows the failure reason in the error ink', async () => {
    const frame = await frameOf(
      row(
        itemOf({
          status: EAgentStatus.Failed,
          endedAt: at(20),
          errorText: 'Typecheck failed in apps/web after 3 attempts',
        }),
      ),
      120,
    )
    expect(frame).toContain('Typecheck failed in apps/web after 3 attempts')
  })
})

const FOUR: SpawnItem[] = [
  itemOf({
    agentId: 'a',
    intent: 'Move all ubuntu-latest jobs to runbox',
    status: EAgentStatus.Running,
    at: at(0),
    files: { count: 11, added: 58, removed: 60 },
  }),
  itemOf({
    agentId: 'b',
    intent: 'Research T3 Code and Chat UI features',
    agentType: 'researcher',
    status: EAgentStatus.Finished,
    at: at(0),
    endedAt: at(10),
  }),
  itemOf({
    agentId: 'c',
    intent: 'Inventory Atlas client UI features',
    agentType: 'explore',
    status: EAgentStatus.Finished,
    at: at(0),
    endedAt: at(4),
  }),
  itemOf({
    agentId: 'd',
    intent: 'Fix the flaky diff worker spec',
    status: EAgentStatus.Failed,
    at: at(0),
    endedAt: at(2),
    errorText: 'Typecheck failed in apps/web after 3 attempts',
  }),
]

describe('the spawn group mounts', () => {
  it('lists every member while a sibling runs, with a counts header', async () => {
    const frame = await frameOf(
      <SpawnGroupBlock members={agentMembersOf(FOUR)} cells={100} now={NOW} />,
      100,
    )
    expect(frame).toContain('4 sub-agents')
    expect(frame).toContain('1 running, 2 done, 1 failed')
    expect(frame).toContain('Move all ubuntu-latest jobs to runbox')
    expect(frame).toContain('Research T3 Code and Chat UI features')
    expect(frame).toContain('Inventory Atlas client UI features')
    expect(frame).toContain('Fix the flaky diff worker spec')
    expect(frame).toContain('Typecheck failed in apps/web after 3 attempts')
  })

  it('opens a card of one while its member runs', async () => {
    const frame = await frameOf(
      <SpawnGroupBlock members={agentMembersOf([itemOf()])} cells={100} now={NOW} />,
      100,
    )
    expect(frame).toContain('1 running')
    expect(frame.split('Move ubuntu-latest jobs to runbox')).toHaveLength(3)
    expect(frame).toContain('builder')
  })

  it('keeps the members listed once all settle', async () => {
    const settled = FOUR.map((item) =>
      item.status === EAgentStatus.Running
        ? { ...item, status: EAgentStatus.Finished, endedAt: at(18) }
        : item,
    )
    const frame = await frameOf(
      <SpawnGroupBlock members={agentMembersOf(settled)} cells={100} now={NOW} />,
      100,
    )
    expect(frame).toContain('4 sub-agents')
    expect(frame).toContain('Move all ubuntu-latest jobs to runbox')
    expect(frame).toContain('Fix the flaky diff worker spec')
  })

  it('hides the members once the operator collapses the group', async () => {
    const frame = await frameOf(
      <SpawnGroupBlock
        members={agentMembersOf(FOUR)}
        cells={100}
        now={NOW}
        open={false}
        onToggle={() => undefined}
      />,
      100,
    )
    expect(frame).toContain('4 sub-agents')
    expect(frame).not.toContain('Move all ubuntu-latest jobs to runbox')
  })

  it('caps the expanded list and offers Show all', async () => {
    const many: SpawnItem[] = Array.from({ length: 12 }, (_, index) =>
      itemOf({
        agentId: `m${index}`,
        intent: `member ${index + 1} task`,
        status: EAgentStatus.Finished,
        at: at(0),
        endedAt: at(1),
      }),
    )
    const frame = await frameOf(
      <SpawnGroupBlock
        members={agentMembersOf(many)}
        cells={100}
        now={NOW}
        open
        onToggle={() => undefined}
      />,
      100,
    )
    expect(frame).toContain('12 sub-agents')
    expect(frame).toContain('member 5 task')
    expect(frame).not.toContain('member 6 task')
    expect(frame).toContain('Show all 12')
  })
})
