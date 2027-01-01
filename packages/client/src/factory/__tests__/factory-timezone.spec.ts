import { describe, expect, it } from 'bun:test'

import { factoryOtherZoneOf, factoryTimezoneOf } from '../factory-timezone'
import { jobOf, viewOf } from './fixtures'

const zones = { preferred: 'Europe/London', device: 'Asia/Tokyo' }

describe('the zone a job names beside its schedule', () => {
  it('is named only when it is not the zone the form is headed with', () => {
    expect(factoryOtherZoneOf({ zone: 'Europe/London', heading: 'UTC' })).toBe('London time')
    expect(factoryOtherZoneOf({ zone: 'UTC', heading: 'UTC' })).toBeNull()
    expect(factoryOtherZoneOf({ zone: null, heading: 'UTC' })).toBeNull()
  })
})

describe('the time zone of a factory', () => {
  it('is the zone its jobs already run in', () => {
    const view = viewOf({ jobs: [jobOf()] })
    expect(factoryTimezoneOf({ view, ...zones })).toBe('UTC')
  })

  it('is the preferred routine zone before the first job', () => {
    expect(factoryTimezoneOf({ view: viewOf(), ...zones })).toBe('Europe/London')
  })

  it('is the zone of the device when nothing is preferred', () => {
    expect(factoryTimezoneOf({ view: viewOf(), preferred: '', device: 'Asia/Tokyo' })).toBe(
      'Asia/Tokyo',
    )
  })
})
