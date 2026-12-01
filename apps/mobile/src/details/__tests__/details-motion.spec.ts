import { describe, expect, test } from 'bun:test'

import { appleSpringOf, DETAILS_CLOSE_MS, DETAILS_OPEN_SPRING } from '../details-motion'

const dampingRatioOf = ({ mass, stiffness, damping }: typeof DETAILS_OPEN_SPRING) =>
  damping / (2 * Math.sqrt(stiffness * mass))

const simulate = (spring: typeof DETAILS_OPEN_SPRING) => {
  const step = 1 / 1000
  let position = 0
  let velocity = 0
  let settledAt = 0
  let peak = 0
  for (let time = 0; time < 3; time += step) {
    const force = -spring.stiffness * (position - 1) - spring.damping * velocity
    velocity += (force / spring.mass) * step
    position += velocity * step
    peak = Math.max(peak, position)
    if (Math.abs(position - 1) > 0.02) settledAt = time
  }
  return { settledAt, overshoot: peak - 1 }
}

describe('appleSpringOf', () => {
  test('gives a critically damped spring for no bounce', () => {
    expect(dampingRatioOf(appleSpringOf({ duration: 0.5, bounce: 0 }))).toBeCloseTo(1, 5)
  })

  test('maps bounce to one minus the damping ratio', () => {
    expect(dampingRatioOf(appleSpringOf({ duration: 0.5, bounce: 0.3 }))).toBeCloseTo(0.7, 5)
  })

  test('pins the mass so the library default of 4 never applies', () => {
    expect(appleSpringOf({ duration: 0.35, bounce: 0 }).mass).toBe(1)
  })
})

describe('details card motion', () => {
  test('opens without overshoot', () => {
    expect(simulate(DETAILS_OPEN_SPRING).overshoot).toBeLessThan(0.001)
  })

  test('opens within about a third of a second', () => {
    expect(simulate(DETAILS_OPEN_SPRING).settledAt).toBeLessThan(0.36)
  })

  test('closes faster than it opens', () => {
    expect(DETAILS_CLOSE_MS / 1000).toBeLessThan(simulate(DETAILS_OPEN_SPRING).settledAt)
  })
})
