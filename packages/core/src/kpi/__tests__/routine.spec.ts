import { describe, expect, it } from 'bun:test'

import { EKpiBetter } from '../change'
import {
  existingKpiRefusal,
  importedKpiPointsOf,
  kpiLimitRefusal,
  MAX_IMPORTED_KPI_POINTS,
  ROUTINE_KPI_POINTS,
  routineKpiKeySchema,
  routineKpiLabelSchema,
  routineKpiUnitSchema,
  routineKpiViewOf,
  unknownKpiRefusal,
} from '../routine'
import { kpiViewOf } from '../view'

const named = [
  { key: 'ci-minutes', label: 'CI time on a PR' },
  { key: 'flaky-rate', label: 'Flaky rate' },
  { key: 'open-bugs', label: 'Open bugs' },
]

const ciTime = {
  label: 'CI time on a PR',
  unit: 'min',
  better: EKpiBetter.Lower,
  target: 5,
  points: [
    { at: '2026-12-31', value: 7.1 },
    { at: '2027-01-01', value: 6.7 },
  ],
}

describe('a routine KPI with no reading', () => {
  it('shows a dash, its target and no verdict', () => {
    expect(kpiViewOf({ ...ciTime, points: [] })).toEqual({
      label: 'CI time on a PR',
      value: '—',
      suffix: '',
      change: 'no reading yet',
      delta: 'no reading yet',
      isGood: null,
      target: 'target ≤ 5',
      trend: [],
      summary: 'CI time on a PR: no reading yet, target at most 5 min',
    })
  })

  it('has no target words without a target', () => {
    const view = routineKpiViewOf({ ...ciTime, target: null, points: [] })

    expect(view.target).toBeNull()
    expect(view.summary).toBe('CI time on a PR: no reading yet')
  })
})

describe('routineKpiViewOf', () => {
  it('reads a stored KPI as the fence reads it', () => {
    expect(routineKpiViewOf(ciTime)).toEqual(kpiViewOf(ciTime))
  })

  it('draws a line as long as the readings a screen gets', () => {
    const points = Array.from({ length: ROUTINE_KPI_POINTS }, (_, index) => ({
      at: `2027-01-01T00:${String(index).padStart(2, '0')}:00Z`,
      value: index,
    }))

    expect(routineKpiViewOf({ ...ciTime, points }).trend).toHaveLength(ROUTINE_KPI_POINTS)
  })
})

describe('routine KPI fields', () => {
  it.each(['ci-minutes', 'a', 'p95', 'open-bugs-2'])('takes the key %s', (key) => {
    expect(routineKpiKeySchema.safeParse(key).success).toBe(true)
  })

  it.each(['', 'CI', 'ci minutes', '-ci', 'ci-', 'ci--minutes', 'a'.repeat(41)])(
    'refuses the key %j',
    (key) => {
      expect(routineKpiKeySchema.safeParse(key).success).toBe(false)
    },
  )

  it('bounds the label and the unit', () => {
    expect(routineKpiLabelSchema.safeParse('  ').success).toBe(false)
    expect(routineKpiLabelSchema.safeParse('a'.repeat(80)).success).toBe(true)
    expect(routineKpiLabelSchema.safeParse('a'.repeat(81)).success).toBe(false)
    expect(routineKpiUnitSchema.safeParse('').success).toBe(true)
    expect(routineKpiUnitSchema.safeParse('a'.repeat(17)).success).toBe(false)
  })
})

describe('refusals', () => {
  it('names the KPIs that fill the limit and says what to do', () => {
    const text = kpiLimitRefusal(named)

    expect(text).toContain('at most 3 KPIs')
    for (const { key, label } of named) expect(text).toContain(`${key} (${label})`)
    expect(text).toContain('Remove one, then define')
  })

  it('lists the KPIs that exist when a key is unknown', () => {
    const text = unknownKpiRefusal({ key: 'nope', kpis: named })

    expect(text).toContain('no KPI "nope"')
    for (const { key } of named) expect(text).toContain(key)
  })

  it('says to define one when the routine has none', () => {
    expect(unknownKpiRefusal({ key: 'nope', kpis: [] })).toContain('has no KPIs yet')
  })

  it('points a second define at change', () => {
    expect(existingKpiRefusal('ci-minutes')).toContain('use change')
  })
})

describe('importedKpiPointsOf', () => {
  const now = new Date('2027-01-01T12:00:00Z')

  it('turns dates into instants, reading a time without an offset as UTC', () => {
    const imported = importedKpiPointsOf({
      now,
      points: [
        { at: '2026-12-30', value: 1 },
        { at: '2026-12-31T08:00:00', value: 2 },
        { at: '2027-01-01T08:00:00+02:00', value: 3 },
      ],
    })

    expect(imported).toEqual({
      ok: true,
      points: [
        { at: new Date('2026-12-30T00:00:00Z'), value: 1 },
        { at: new Date('2026-12-31T08:00:00Z'), value: 2 },
        { at: new Date('2027-01-01T06:00:00Z'), value: 3 },
      ],
    })
  })

  it('sorts by time and keeps the given order of points at one instant', () => {
    const imported = importedKpiPointsOf({
      now,
      points: [
        { at: '2026-12-31', value: 1 },
        { at: '2026-12-31', value: 2 },
        { at: '2026-12-30', value: 0 },
        { at: '2026-12-31', value: 3 },
      ],
    })

    expect(imported).toEqual({
      ok: true,
      points: [
        { at: new Date('2026-12-30T00:00:00.000Z'), value: 0 },
        { at: new Date('2026-12-31T00:00:00.000Z'), value: 1 },
        { at: new Date('2026-12-31T00:00:00.001Z'), value: 2 },
        { at: new Date('2026-12-31T00:00:00.002Z'), value: 3 },
      ],
    })
  })

  it('takes a date up to a day ahead, for a zone ahead of UTC', () => {
    expect(importedKpiPointsOf({ now, points: [{ at: '2027-01-02', value: 1 }] }).ok).toBe(true)
  })

  it.each([
    ['a date in the future', [{ at: '2027-01-03', value: 1 }], 'in the future'],
    ['a date that is not ISO', [{ at: 'yesterday', value: 1 }], 'at'],
    ['a value that is not finite', [{ at: '2027-01-01', value: Number.NaN }], 'value'],
    [
      'too many points',
      Array.from({ length: MAX_IMPORTED_KPI_POINTS + 1 }, () => ({ at: '2027-01-01', value: 1 })),
      `${MAX_IMPORTED_KPI_POINTS}`,
    ],
  ])('refuses %s', (_name, points, reason) => {
    const imported = importedKpiPointsOf({ now, points })

    expect(imported).toMatchObject({ ok: false })
    expect(imported.ok ? '' : imported.reason).toContain(reason)
  })
})
