import { describe, expect, test } from 'bun:test'

import { RAIL_FALLBACK_MARK_GAP_PX, railMarkPositionsOf } from '../data/rail-positions'

describe('railMarkPositionsOf', () => {
  test('places every loaded mark at its share of the scroll size', () => {
    expect(railMarkPositionsOf({ offsets: [0, 500, 1500], total: 2000 })).toEqual([0, 0.25, 0.75])
  })

  test('clamps a mark that sits past the reported scroll size', () => {
    expect(railMarkPositionsOf({ offsets: [0, 2400], total: 2000 })).toEqual([0, 1])
  })

  test('estimates unloaded history above the first loaded mark', () => {
    const positions = railMarkPositionsOf({
      offsets: [null, null, 400, 1000],
      total: 2000,
    })
    expect(positions[0]).toBe(0)
    expect(positions[1]).toBeCloseTo(600 / 3200, 6)
    expect(positions[2]).toBe(0.5)
    expect(positions[3]).toBeCloseTo(2200 / 3200, 6)
  })

  test('steps unloaded marks by the average gap between loaded ones', () => {
    const positions = railMarkPositionsOf({ offsets: [null, 300, 500, 700], total: 1000 })
    expect(positions[0]).toBe(0)
    expect(positions[1]).toBeCloseTo(500 / 1200, 6)
    expect(positions[2]).toBeCloseTo(700 / 1200, 6)
    expect(positions[3]).toBeCloseTo(900 / 1200, 6)
  })

  test('falls back to one row of spacing without two loaded marks', () => {
    const positions = railMarkPositionsOf({ offsets: [null, 0, null], total: 1000 })
    expect(positions[0]).toBe(0)
    expect(positions[1]).toBeCloseTo(144 / 1144, 6)
    expect(positions[2]).toBeCloseTo(72 / 1144, 6)
    expect(positions[1] - positions[2]).toBeCloseTo(RAIL_FALLBACK_MARK_GAP_PX / 1144, 6)
  })

  test('reports zero for every mark before the list is measured', () => {
    expect(railMarkPositionsOf({ offsets: [null, null, null], total: 0 })).toEqual([0, 0, 0])
  })
})
