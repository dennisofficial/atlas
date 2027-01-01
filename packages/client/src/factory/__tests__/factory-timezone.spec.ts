import { describe, expect, it } from 'bun:test'

import { factoryTimezoneOf } from '../factory-timezone'
import { jobOf, viewOf } from './fixtures'

const zones = { preferred: 'Europe/London', device: 'Asia/Tokyo' }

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
