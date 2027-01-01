import { describe, expect, it } from 'bun:test'

import { EKpiBetter } from '@dltech/atlas-core'

import { PG_ROUTINES_CHANGED_CHANNEL, routinesChangedOfPayload } from '../bus'
import { routineKpiRemoveInputSchema, routineKpiSchema } from '../routine-kpis'
import { routineSchema } from '../routines'
import { parseServerMessage } from '../stream'

const AT = '2027-01-01T08:00:00.000Z'

const kpi = {
  key: 'ci-minutes',
  label: 'CI time on a PR',
  unit: 'min',
  better: EKpiBetter.Lower,
  target: 5,
  points: [{ at: AT, value: 6.7 }],
}

const routine = {
  routineId: 'r1',
  projectId: 'p1',
  name: 'Daily CI',
  prompt: 'Make CI faster',
  cron: '0 9 * * *',
  timezone: 'UTC',
  once: false,
  publisher: 'operator',
  enabled: true,
  model: null,
  effort: null,
  fast: null,
  nextRunAt: AT,
  lastRunAt: null,
  lastSessionId: null,
  createdAt: AT,
  updatedAt: AT,
}

describe('routine KPIs on the wire', () => {
  it('carries a KPI with no target and no reading', () => {
    const bare = { ...kpi, unit: '', target: null, points: [] }

    expect(routineKpiSchema.parse(bare)).toEqual(bare)
  })

  it('rides on a routine, and a routine without the field still reads', () => {
    expect(routineSchema.parse({ ...routine, kpis: [kpi] }).kpis).toEqual([kpi])
    expect(routineSchema.parse(routine).kpis).toBeUndefined()
  })

  it('removes one KPI by routine and key', () => {
    const input = { routineId: 'r1', key: 'ci-minutes' }

    expect(routineKpiRemoveInputSchema.parse(input)).toEqual(input)
    expect(routineKpiRemoveInputSchema.safeParse({ routineId: 'r1' }).success).toBe(false)
  })

  it('names the routines changed channel and reads its payload', () => {
    expect(PG_ROUTINES_CHANGED_CHANNEL).toBe('atlas_routines_changed')
    const change = { userId: 'u1', projectId: 'p1' }
    expect(routinesChangedOfPayload(JSON.stringify(change))).toEqual(change)
    expect(routinesChangedOfPayload('not json')).toBeUndefined()
    expect(routinesChangedOfPayload(JSON.stringify({ userId: 'u1' }))).toBeUndefined()
  })

  it('tells an open screen which project to read again', () => {
    const frame = { type: 'routines-changed', id: 'sub-2', projectId: 'p1' }

    expect(parseServerMessage(frame)).toMatchObject({ ok: true, message: frame })
  })
})
