import { describe, expect, it } from 'bun:test'

import { Laps } from '../laps'

const steppedClock = (): (() => number) => {
  let now = 0
  return () => {
    now += 2.34
    return now
  }
}

describe('Laps', () => {
  it('names how long each piece of work took, rounded to a tenth of a millisecond', async () => {
    const laps = new Laps(steppedClock())

    expect(laps.measure('sync', () => 'a')).toBe('a')
    expect(await laps.time('async', async () => 'b')).toBe('b')

    expect(laps.timings()).toEqual({ sync: 2.3, async: 2.3 })
  })

  it('adds up work that runs under one name more than once', () => {
    const laps = new Laps(steppedClock())

    laps.measure('rule', () => undefined)
    laps.measure('rule', () => undefined)

    expect(laps.timings()).toEqual({ rule: 4.7 })
  })

  it('still counts work that throws', async () => {
    const laps = new Laps(steppedClock())

    await expect(
      laps.time('failing', async () => {
        throw new Error('no')
      }),
    ).rejects.toThrow('no')

    expect(laps.timings()).toEqual({ failing: 2.3 })
  })
})
