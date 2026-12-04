import { describe, expect, it } from 'bun:test'

import {
  busyResizeMessageOf,
  podDiskRestartBody,
  powerFailureTextOf,
  resizeFailureTextOf,
} from '../pod-model'
import { sparklinePointsOf } from '../pod-sparkline-model'

describe('busyResizeMessageOf', () => {
  it('names what is still running before the restart warning', () => {
    expect(
      busyResizeMessageOf({ running: ['2 shells', 'Agent turn'], detail: podDiskRestartBody(40) }),
    ).toBe('2 shells, Agent turn running. The pod restarts with a 40 GB disk. Files are kept.')
  })

  it('shows only the warning when nothing runs', () => {
    expect(busyResizeMessageOf({ running: [], detail: 'Files are kept.' })).toBe('Files are kept.')
  })
})

describe('failure text', () => {
  it('adds the reason after the fixed sentence', () => {
    expect(resizeFailureTextOf('No capacity')).toBe('Could not resize the pod. No capacity')
    expect(resizeFailureTextOf('')).toBe('Could not resize the pod.')
    expect(powerFailureTextOf('A shell is running')).toBe(
      'Could not stop the pod. A shell is running',
    )
  })
})

describe('sparklinePointsOf', () => {
  const frame = { windowMs: 1_000, width: 100, height: 22 }

  it('draws nothing without samples', () => {
    expect(sparklinePointsOf({ ...frame, points: [] })).toBe('')
  })

  it('draws a lone sample as a dot at the right edge', () => {
    expect(sparklinePointsOf({ ...frame, points: [{ at: 5_000, percent: 50 }] })).toBe(
      '100.0,11.0 100.0,11.0',
    )
  })

  it('places samples by time on a fixed window, so a young series fills only the right part', () => {
    const points = [
      { at: 5_800, percent: 0 },
      { at: 5_900, percent: 100 },
      { at: 6_000, percent: 50 },
    ]
    expect(sparklinePointsOf({ ...frame, points })).toBe('80.0,21.0 90.0,1.0 100.0,11.0')
  })

  it('drops samples older than the window', () => {
    const points = [
      { at: 0, percent: 100 },
      { at: 1_500, percent: 0 },
      { at: 2_000, percent: 0 },
    ]
    expect(sparklinePointsOf({ ...frame, points })).toBe('50.0,21.0 100.0,21.0')
  })
})
