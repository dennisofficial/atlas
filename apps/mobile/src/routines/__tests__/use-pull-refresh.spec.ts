import { describe, expect, it } from 'bun:test'

import { isPullRunning } from '../use-pull-refresh'

describe('pull to refresh', () => {
  it('spins from the pull until the next load settles', () => {
    expect(isPullRunning({ pulledAt: 3, settled: 3 })).toBe(true)
    expect(isPullRunning({ pulledAt: 3, settled: 4 })).toBe(false)
  })

  it('does not spin for a load that nobody pulled for', () => {
    expect(isPullRunning({ pulledAt: null, settled: 0 })).toBe(false)
  })
})
