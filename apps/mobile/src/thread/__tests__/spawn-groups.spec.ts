import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '@dltech/atlas-core'

import {
  ERowKind,
  type ImagesRow,
  type SpawnGroupRow,
  type SpawnRow,
  type ThreadRow,
} from '../rows'
import { groupedSpawnRowsOf, spawnGroupKeyOf } from '../spawn-groups'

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

const isOpenNever = () => false

const groupsIn = (rows: readonly ThreadRow[]): SpawnGroupRow[] =>
  groupedSpawnRowsOf({ rows, isOpen: isOpenNever }).filter(
    (row): row is SpawnGroupRow => row.kind === ERowKind.SpawnGroup,
  )

describe('groupedSpawnRowsOf', () => {
  it('leaves a lone spawn as a plain row', () => {
    const rows = groupedSpawnRowsOf({ rows: [spawnOf()], isOpen: isOpenNever })

    expect(rows).toHaveLength(1)
    expect(rows[0]?.kind).toBe(ERowKind.Spawn)
  })

  it('collects two or more consecutive spawns into one group keyed on the first agent', () => {
    const rows = groupedSpawnRowsOf({
      rows: [spawnOf({ id: 's1', agentId: 'first' }), spawnOf({ id: 's2', agentId: 'second' })],
      isOpen: isOpenNever,
    })

    expect(rows).toHaveLength(1)
    const [group] = groupsIn(rows)
    expect(group?.id).toBe('spawn-group:first')
    expect(group?.members.map((member) => member.id)).toEqual(['s1', 's2'])
  })

  it('keeps a run apart when another row separates it', () => {
    const rows = groupedSpawnRowsOf({
      rows: [spawnOf({ id: 's1' }), imagesOf('img'), spawnOf({ id: 's2' })],
      isOpen: isOpenNever,
    })

    expect(rows.map((row) => row.kind)).toEqual([ERowKind.Spawn, ERowKind.Images, ERowKind.Spawn])
  })

  it('opens a group while a member runs, whatever the stored toggle says', () => {
    const [group] = groupsIn([spawnOf({ id: 's1' }), spawnOf({ id: 's2' })])

    expect(group?.running).toBe(true)
    expect(group?.open).toBe(true)
  })

  it('follows the stored toggle once every member settles', () => {
    const settled = [
      spawnOf({ id: 's1', status: EAgentStatus.Finished }),
      spawnOf({ id: 's2', status: EAgentStatus.Failed }),
    ]

    const closed = groupedSpawnRowsOf({ rows: settled, isOpen: isOpenNever })
    const opened = groupedSpawnRowsOf({ rows: settled, isOpen: () => true })

    expect(groupsIn(closed)[0]?.open).toBe(false)
    expect(groupsIn(opened)[0]?.open).toBe(true)
  })
})

describe('spawnGroupKeyOf', () => {
  it('falls back to the row id when the first member has no agent id', () => {
    expect(spawnGroupKeyOf([spawnOf({ agentId: '', id: 'evt_x' })])).toBe('spawn-group:evt_x')
  })
})
