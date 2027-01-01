import { describe, expect, it } from 'bun:test'

import { isKpiLanguage, kpiFenceOf } from '../fence'

const one = '{"label":"A","better":"lower","points":[{"at":"2027-01-01","value":1}]}'

describe('isKpiLanguage', () => {
  it('claims kpi in any case and nothing else', () => {
    expect(isKpiLanguage('kpi')).toBe(true)
    expect(isKpiLanguage('KPI')).toBe(true)
    expect(isKpiLanguage('json')).toBe(false)
    expect(isKpiLanguage(undefined)).toBe(false)
  })
})

describe('kpiFenceOf', () => {
  it('gives the cards of a valid body, closed or not', () => {
    for (const closed of [true, false]) {
      expect(kpiFenceOf({ source: one, closed })).toMatchObject({ kpis: [{ label: 'A' }] })
    }
  })

  it('falls back on a closed body it cannot read', () => {
    expect(kpiFenceOf({ source: '{"label":', closed: true })).toBeNull()
    expect(kpiFenceOf({ source: '', closed: true })).toBeNull()
  })

  it('waits on an open body, sized by the labels seen so far', () => {
    expect(kpiFenceOf({ source: '', closed: false })).toEqual({ pending: 1 })
    expect(kpiFenceOf({ source: '[{"label":"A","poi', closed: false })).toEqual({ pending: 1 })
    expect(kpiFenceOf({ source: `[${one}, {"label" : "B", "unit":`, closed: false })).toEqual({
      pending: 2,
    })
  })

  it('never waits for more than three', () => {
    const source = '[{"label":1},{"label":2},{"label":3},{"label":4}'

    expect(kpiFenceOf({ source, closed: false })).toEqual({ pending: 3 })
  })

  it('does not wait on an open body that is already wrong', () => {
    expect(kpiFenceOf({ source: 'CI time: 4 min', closed: false })).toBeNull()
    expect(kpiFenceOf({ source: '{"label":"A"}', closed: false })).toBeNull()
  })
})
