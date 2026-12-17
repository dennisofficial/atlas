import { describe, expect, it } from 'bun:test'

import { ESidebarDensity, SIDEBAR_DENSITY_CHOICES, sidebarDensityOf } from '../sidebar-density'

describe('sidebarDensityOf', () => {
  it('reads a stored compact choice', () => {
    expect(sidebarDensityOf('compact')).toBe(ESidebarDensity.Compact)
  })

  it('reads a stored comfortable choice', () => {
    expect(sidebarDensityOf('comfortable')).toBe(ESidebarDensity.Comfortable)
  })

  it('falls back to comfortable for nothing stored or an unknown value', () => {
    expect(sidebarDensityOf(null)).toBe(ESidebarDensity.Comfortable)
    expect(sidebarDensityOf(undefined)).toBe(ESidebarDensity.Comfortable)
    expect(sidebarDensityOf('dense')).toBe(ESidebarDensity.Comfortable)
  })
})

describe('SIDEBAR_DENSITY_CHOICES', () => {
  it('offers comfortable first, then compact', () => {
    expect(SIDEBAR_DENSITY_CHOICES.map((choice) => choice.label)).toEqual([
      'Comfortable',
      'Compact',
    ])
    expect(SIDEBAR_DENSITY_CHOICES.map((choice) => choice.density)).toEqual([
      ESidebarDensity.Comfortable,
      ESidebarDensity.Compact,
    ])
  })
})
