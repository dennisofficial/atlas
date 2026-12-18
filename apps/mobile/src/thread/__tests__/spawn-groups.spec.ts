import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '@dltech/atlas-core'
import { EShellTone, type SpawnItem } from '@dltech/atlas-client/transcript'

import {
  ERowKind,
  type ImagesRow,
  type SpawnGroupRow,
  type SpawnRow,
  type ThreadRow,
} from '../rows'
import {
  dockRowsOf,
  groupedSpawnRowsOf,
  spawnGroupKeyOf,
  toggledOverrideOf,
  aggregateGroupRowOf,
} from '../spawn-groups'

const spawnOf = (extra: Partial<SpawnRow> = {}): SpawnRow => ({
  kind: ERowKind.Spawn,
  id: 'evt_spawn',
  agentId: 'thr_child',
  agentType: 'explore',
  intent: 'vault audit',
  status: EAgentStatus.Running,
  at: '2026-11-08T20:00:03.000Z',
  ...extra,
})

const imagesOf = (id: string): ImagesRow => ({ kind: ERowKind.Images, id, images: [] })

const overrideNever = () => undefined

const running = (): ThreadRow[] => [
  spawnOf({ id: 's1', group: 'step-1' }),
  spawnOf({ id: 's2', group: 'step-1' }),
]

const settled = (): ThreadRow[] => [
  spawnOf({ id: 's1', status: EAgentStatus.Finished, group: 'step-1' }),
  spawnOf({ id: 's2', status: EAgentStatus.Failed, group: 'step-1' }),
]

const groupsIn = ({
  rows,
  overrideOf = overrideNever,
}: {
  rows: readonly ThreadRow[]
  overrideOf?: (key: string) => boolean | undefined
}): SpawnGroupRow[] =>
  groupedSpawnRowsOf({ rows, overrideOf }).filter(
    (row): row is SpawnGroupRow => row.kind === ERowKind.SpawnGroup,
  )

const overrideFor = (key: string, value: boolean) => (candidate: string) =>
  candidate === key ? value : undefined

describe('groupedSpawnRowsOf', () => {
  it('draws a lone spawn as an open card of one', () => {
    const rows = groupedSpawnRowsOf({ rows: [spawnOf()], overrideOf: overrideNever })

    expect(rows).toHaveLength(1)
    expect(rows[0]?.kind).toBe(ERowKind.SpawnGroup)
    expect(rows[0]?.kind === ERowKind.SpawnGroup ? rows[0].open : false).toBe(true)
  })

  it('collects two or more consecutive spawns of one spawn step into one group keyed on the first agent', () => {
    const rows = groupedSpawnRowsOf({
      rows: [
        spawnOf({ id: 's1', agentId: 'first', group: 'step-1' }),
        spawnOf({ id: 's2', agentId: 'second', group: 'step-1' }),
      ],
      overrideOf: overrideNever,
    })

    expect(rows).toHaveLength(1)
    const [group] = groupsIn({ rows })
    expect(group?.id).toBe('spawn-group:first')
    expect(group?.members.map((member) => member.id)).toEqual(['s1', 's2'])
  })

  it('keeps adjacent spawns of different spawn steps as separate rows', () => {
    const rows = groupedSpawnRowsOf({
      rows: [
        spawnOf({ id: 's1', agentId: 'first', group: 'step-1' }),
        spawnOf({ id: 's2', agentId: 'second', group: 'step-2' }),
      ],
      overrideOf: overrideNever,
    })

    expect(rows.map((row) => row.kind)).toEqual([ERowKind.SpawnGroup, ERowKind.SpawnGroup])
  })

  it('keeps a run apart when another row separates it', () => {
    const rows = groupedSpawnRowsOf({
      rows: [spawnOf({ id: 's1' }), imagesOf('img'), spawnOf({ id: 's2' })],
      overrideOf: overrideNever,
    })

    expect(rows.map((row) => row.kind)).toEqual([
      ERowKind.SpawnGroup,
      ERowKind.Images,
      ERowKind.SpawnGroup,
    ])
  })

  it('opens a running group when the operator has not touched it', () => {
    const [group] = groupsIn({ rows: running() })

    expect(group?.running).toBe(true)
    expect(group?.open).toBe(true)
  })

  it('stays collapsed once the operator collapses a running group', () => {
    const [group] = groupsIn({
      rows: running(),
      overrideOf: overrideFor('spawn-group:thr_child', false),
    })

    expect(group?.running).toBe(true)
    expect(group?.open).toBe(false)
  })

  it('keeps a group open when it settles untouched', () => {
    const [group] = groupsIn({ rows: settled() })

    expect(group?.running).toBe(false)
    expect(group?.open).toBe(true)
  })

  it('stays collapsed once the operator collapses a settled group', () => {
    const [group] = groupsIn({
      rows: settled(),
      overrideOf: overrideFor('spawn-group:thr_child', false),
    })

    expect(group?.running).toBe(false)
    expect(group?.open).toBe(false)
  })
})

describe('toggledOverrideOf', () => {
  it('collapses an open running group and keeps it collapsed while it runs', () => {
    const collapsed = toggledOverrideOf({
      overrides: new Map(),
      key: 'spawn-group:thr_child',
      open: true,
    })
    const [group] = groupsIn({ rows: running(), overrideOf: (key) => collapsed.get(key) })

    expect(collapsed.get('spawn-group:thr_child')).toBe(false)
    expect(group?.running).toBe(true)
    expect(group?.open).toBe(false)
  })

  it('opens a settled group and keeps it open', () => {
    const opened = toggledOverrideOf({
      overrides: new Map(),
      key: 'spawn-group:thr_child',
      open: false,
    })
    const [group] = groupsIn({ rows: settled(), overrideOf: (key) => opened.get(key) })

    expect(opened.get('spawn-group:thr_child')).toBe(true)
    expect(group?.open).toBe(true)
  })
})

describe('aggregateGroupRowOf', () => {
  it('keys the aggregate on the run anchor and its answer and starts open', () => {
    const group = aggregateGroupRowOf({
      members: [
        spawnOf({ id: 's1', agentId: 'first', status: EAgentStatus.Finished }),
        spawnOf({ id: 'evt_fail', agentId: 'second', status: EAgentStatus.Failed }),
      ],
      answerId: 'a1',
    })

    expect(group.id).toBe('spawn-group:first@a1')
    expect(group.open).toBe(true)
    expect(group.failed).toBe(true)
    expect(group.members.map((member) => member.id)).toEqual(['s1', 'evt_fail'])
  })

  it('keeps the same agent apart in two turns', () => {
    const members = [spawnOf({ id: 's1', agentId: 'first', status: EAgentStatus.Finished })]
    expect(aggregateGroupRowOf({ members, answerId: 'a1' }).id).not.toBe(
      aggregateGroupRowOf({ members, answerId: 'a2' }).id,
    )
  })

  it('lets the operator collapse an aggregate card through its override', () => {
    const aggregate = aggregateGroupRowOf({
      members: [spawnOf({ status: EAgentStatus.Finished })],
      answerId: 'a1',
    })
    const rows = groupedSpawnRowsOf({
      rows: [aggregate],
      overrideOf: overrideFor(aggregate.id, false),
    })

    expect(rows.map((row) => (row.kind === ERowKind.SpawnGroup ? row.open : null))).toEqual([false])
  })

  it('does not merge a card that follows the aggregate into its own group again', () => {
    const aggregate = aggregateGroupRowOf({
      members: [spawnOf({ id: 's1', agentId: 'first', status: EAgentStatus.Finished })],
      answerId: 'a1',
    })
    const rows = groupedSpawnRowsOf({
      rows: [aggregate, spawnOf({ id: 's2', agentId: 'second', status: EAgentStatus.Finished })],
      overrideOf: overrideNever,
    })

    expect(rows.map((row) => row.id)).toEqual([aggregate.id, 'spawn-group:second'])
  })
})

describe('spawnGroupKeyOf', () => {
  it('falls back to the row id when the first member has no agent id', () => {
    expect(spawnGroupKeyOf([spawnOf({ agentId: '', id: 'evt_x' })])).toBe('spawn-group:evt_x')
  })
})

const itemOf = (extra: Partial<SpawnItem> = {}): SpawnItem => ({
  id: 'evt_spawn',
  agentId: 'thr_child',
  agentType: 'explore',
  intent: 'vault audit',
  status: EAgentStatus.Running,
  at: '2026-11-08T20:00:03.000Z',
  ...extra,
})

describe('dockRowsOf', () => {
  it('is empty when nothing is docked', () => {
    expect(dockRowsOf({ docked: [], shells: [], overrideOf: overrideNever })).toEqual([])
  })

  it('renders a lone docked agent as a card of one', () => {
    const rows = dockRowsOf({ docked: [itemOf()], shells: [], overrideOf: overrideNever })

    expect(rows).toHaveLength(1)
    expect(rows[0]?.kind).toBe(ERowKind.SpawnGroup)
  })

  it('groups two or more docked agents, open while one runs', () => {
    const rows = dockRowsOf({
      docked: [
        itemOf({ agentId: 'first' }),
        itemOf({ agentId: 'second', status: EAgentStatus.Finished }),
      ],
      shells: [],
      overrideOf: overrideNever,
    })

    expect(rows).toHaveLength(1)
    const group = rows[0]
    if (group?.kind !== ERowKind.SpawnGroup) throw new Error('expected a group')
    expect(group.id).toBe('spawn-group:first')
    expect(
      group.members.flatMap((member) => (member.kind === ERowKind.Spawn ? [member.agentId] : [])),
    ).toEqual(['first', 'second'])
    expect(group.open).toBe(true)
  })

  it('draws a lone running shell as an open card of its own with its command', () => {
    const rows = dockRowsOf({
      docked: [],
      shells: [
        {
          id: 'sh_watch',
          command: 'bun run watch',
          tone: EShellTone.Running,
          at: '2026-11-08T20:00:03.000Z',
        },
      ],
      overrideOf: overrideNever,
    })

    expect(rows).toHaveLength(1)
    const group = rows[0]
    if (group?.kind !== ERowKind.SpawnGroup) throw new Error('expected a group')
    expect(group.open).toBe(true)
    expect(group.members[0]).toMatchObject({ kind: ERowKind.Shell, command: 'bun run watch' })
  })

  it('opens a lone docked agent while it runs, and collapses it on the operator toggle', () => {
    const untouched = dockRowsOf({ docked: [itemOf()], shells: [], overrideOf: overrideNever })
    const collapsed = dockRowsOf({
      docked: [itemOf()],
      shells: [],
      overrideOf: overrideFor('spawn-group:thr_child', false),
    })

    expect(untouched[0]?.kind === ERowKind.SpawnGroup ? untouched[0].open : false).toBe(true)
    expect(collapsed[0]?.kind === ERowKind.SpawnGroup ? collapsed[0].open : true).toBe(false)
  })

  it('keeps a settled dock group open unless the operator collapses it', () => {
    const docked = [
      itemOf({ agentId: 'first', status: EAgentStatus.Finished }),
      itemOf({ agentId: 'second', status: EAgentStatus.Failed }),
    ]
    const untouched = dockRowsOf({ docked, shells: [], overrideOf: overrideNever })
    const collapsed = dockRowsOf({
      docked,
      shells: [],
      overrideOf: overrideFor('spawn-group:first', false),
    })

    expect(untouched[0]?.kind === ERowKind.SpawnGroup ? untouched[0].open : false).toBe(true)
    expect(collapsed[0]?.kind === ERowKind.SpawnGroup ? collapsed[0].open : true).toBe(false)
  })
})
