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
  it('draws nothing without samples', () => {
    expect(sparklinePointsOf({ percents: [], width: 70, height: 20 })).toBe('')
  })

  it('draws a flat line for one sample', () => {
    expect(sparklinePointsOf({ percents: [50], width: 70, height: 20 })).toBe('0.0,10.0 70.0,10.0')
  })

  it('puts a full sample at the top and an empty sample at the bottom inside the stroke inset', () => {
    expect(sparklinePointsOf({ percents: [0, 100, 50], width: 100, height: 22 })).toBe(
      '0.0,21.0 50.0,1.0 100.0,11.0',
    )
  })
})
