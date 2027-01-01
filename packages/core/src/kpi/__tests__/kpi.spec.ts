import { describe, expect, it } from 'bun:test'

import { EKpiBetter, EKpiDirection, EKpiTone, kpiChangeOf } from '../change'
import { formatKpiNumber } from '../format'
import { parseKpiBlock } from '../schema'
import { kpiViewOf } from '../view'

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

const bodyOf = (kpi: object): string => JSON.stringify(kpi)

describe('parseKpiBlock', () => {
  it('reads one object as a list of one', () => {
    expect(parseKpiBlock(bodyOf(ciTime))).toEqual([ciTime])
  })

  it('reads an array of up to three', () => {
    expect(parseKpiBlock(bodyOf([ciTime, ciTime, ciTime]))).toHaveLength(3)
  })

  it('refuses an empty array and a fourth KPI', () => {
    expect(parseKpiBlock('[]')).toBeNull()
    expect(parseKpiBlock(bodyOf([ciTime, ciTime, ciTime, ciTime]))).toBeNull()
  })

  it('takes a missing unit as empty and a missing target as none', () => {
    const [kpi] = parseKpiBlock(
      '{"label":"Open bugs","better":"lower","points":[{"at":"2027-01-01","value":3}]}',
    ) ?? [undefined]

    expect(kpi?.unit).toBe('')
    expect(kpi?.target).toBeUndefined()
  })

  it('takes date-times with and without an offset', () => {
    const body = bodyOf({
      ...ciTime,
      points: [
        { at: '2027-01-01T08:00:00+02:00', value: 1 },
        { at: '2027-01-01T07:00:00Z', value: 2 },
      ],
    })

    expect(parseKpiBlock(body)).toHaveLength(1)
  })

  it.each([
    ['text that is not JSON', 'kpi: 4'],
    ['a truncated body', '{"label":"CI"'],
    ['no points', bodyOf({ ...ciTime, points: [] })],
    ['a blank label', bodyOf({ ...ciTime, label: '   ' })],
    ['an unknown direction', bodyOf({ ...ciTime, better: 'sideways' })],
    ['a value that is text', bodyOf({ ...ciTime, points: [{ at: '2027-01-01', value: '3' }] })],
    ['a missing value', bodyOf({ ...ciTime, points: [{ at: '2027-01-01', value: null }] })],
    ['a date that is not ISO', bodyOf({ ...ciTime, points: [{ at: 'today', value: 3 }] })],
    ['points out of order', bodyOf({ ...ciTime, points: [...ciTime.points].reverse() })],
  ])('refuses %s', (_name, body) => {
    expect(parseKpiBlock(body)).toBeNull()
  })

  it.each(['UTC', 'Asia/Tokyo', 'America/New_York'])(
    'orders a date-time without an offset as UTC in %s',
    (zone) => {
      const original = process.env.TZ
      const bodyAt = (...ats: string[]) =>
        bodyOf({ ...ciTime, points: ats.map((at) => ({ at, value: 1 })) })
      try {
        process.env.TZ = zone
        expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone)

        expect(parseKpiBlock(bodyAt('2027-01-01', '2027-01-01T01:00:00'))).not.toBeNull()
        expect(parseKpiBlock(bodyAt('2027-01-01T01:00:00', '2027-01-01T00:30:00Z'))).toBeNull()
      } finally {
        process.env.TZ = original ?? 'UTC'
      }
    },
  )
})

describe('kpiChangeOf', () => {
  const changeOf = (values: number[], better = EKpiBetter.Lower) => kpiChangeOf({ values, better })

  it('has no change for one reading', () => {
    expect(changeOf([4])).toBeNull()
  })

  it('compares the last reading with the one before it', () => {
    expect(changeOf([100, 7.1, 6.7])?.direction).toBe(EKpiDirection.Falling)
    expect(changeOf([100, 7.1, 6.7])?.delta).toBeCloseTo(-0.4)
  })

  it.each([
    [[1, 2], EKpiBetter.Lower, EKpiDirection.Rising, EKpiTone.Bad],
    [[1, 2], EKpiBetter.Higher, EKpiDirection.Rising, EKpiTone.Good],
    [[2, 1], EKpiBetter.Lower, EKpiDirection.Falling, EKpiTone.Good],
    [[2, 1], EKpiBetter.Higher, EKpiDirection.Falling, EKpiTone.Bad],
    [[2, 2], EKpiBetter.Higher, EKpiDirection.Flat, EKpiTone.Neutral],
    [[-3, -5], EKpiBetter.Lower, EKpiDirection.Falling, EKpiTone.Good],
  ])('judges %j with %s better', (values, better, direction, tone) => {
    expect(changeOf(values, better)).toMatchObject({ direction, tone })
  })

  it('calls float noise flat', () => {
    expect(changeOf([0.3, 0.1 + 0.2])?.direction).toBe(EKpiDirection.Flat)
  })
})

describe('formatKpiNumber', () => {
  it.each([
    [0, '0'],
    [6.7, '6.7'],
    [6.749, '6.75'],
    [-0.39999999999999947, '-0.4'],
    [0.00421, '0.00421'],
    [1234.5, '1,234.5'],
    [-12000, '-12,000'],
    [999999, '999,999'],
    [1234567.891, '1.23M'],
    [2500000000, '2.5B'],
    [-3000000000000, '-3T'],
    [1e-9, '0.000000001'],
  ])('writes %d as %s', (value, text) => {
    expect(formatKpiNumber(value)).toBe(text)
  })
})

describe('kpiViewOf', () => {
  it('words a good fall with its target', () => {
    expect(kpiViewOf(ciTime)).toEqual({
      label: 'CI time on a PR',
      value: '6.7',
      suffix: ' min',
      change: '↓ 0.4 better',
      delta: '−0.4',
      isGood: true,
      target: 'target ≤ 5',
      trend: [1, 0],
      summary: 'CI time on a PR: 6.7 min, down 0.4, better, target at most 5 min',
    })
  })

  it('words a bad rise against a higher-is-better percentage without a target', () => {
    const view = kpiViewOf({
      label: 'Flaky rate',
      unit: '%',
      better: EKpiBetter.Lower,
      points: [
        { at: '2026-12-31', value: 2 },
        { at: '2027-01-01', value: 3.5 },
      ],
    })

    expect(view.suffix).toBe('%')
    expect(view.change).toBe('↑ 1.5 worse')
    expect(view.delta).toBe('+1.5')
    expect(view.isGood).toBe(false)
    expect(view.target).toBeNull()
    expect(view.summary).toBe('Flaky rate: 3.5%, up 1.5, worse')
  })

  it('words a flat reading without a verdict', () => {
    const view = kpiViewOf({
      ...ciTime,
      better: EKpiBetter.Higher,
      points: [
        { at: '2026-12-31', value: 4 },
        { at: '2027-01-01', value: 4 },
      ],
    })

    expect(view.change).toBe('→ no change')
    expect(view.delta).toBe('0')
    expect(view.isGood).toBeNull()
    expect(view.target).toBe('target ≥ 5')
    expect(view.trend).toEqual([0.5, 0.5])
  })

  it('shows one reading with no change and no line', () => {
    const view = kpiViewOf({ ...ciTime, unit: '', points: [{ at: '2027-01-01', value: 3 }] })

    expect(view.suffix).toBe('')
    expect(view.change).toBe('first reading')
    expect(view.delta).toBe('first reading')
    expect(view.isGood).toBeNull()
    expect(view.trend).toEqual([])
  })

  it('keeps only the newest readings in the trend', () => {
    const points = Array.from({ length: 40 }, (_, index) => ({
      at: `2027-01-01T00:${String(index).padStart(2, '0')}:00Z`,
      value: index,
    }))

    const { trend } = kpiViewOf({ ...ciTime, points })

    expect(trend).toHaveLength(24)
    expect(trend[0]).toBe(0)
    expect(trend.at(-1)).toBe(1)
  })
})
