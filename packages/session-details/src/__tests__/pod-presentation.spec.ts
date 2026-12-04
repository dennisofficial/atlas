import { describe, expect, it } from 'bun:test'

import type { PodMetricsSample } from '../pod-metrics-series'
import {
  podCanResize,
  podDiskGrowingGbOf,
  podDiskGrowOptionsOf,
  podPowerBusyOf,
  podPowerLabelOf,
  podShapeOptionsOf,
  podStartFailedBodyOf,
  podStateTextOf,
  podUsageOf,
} from '../pod-presentation'
import { EPodState } from '../pod-state'

const sample = (overrides: Partial<PodMetricsSample> = {}): PodMetricsSample => ({
  t: 1,
  cpu: 42.4,
  ramGb: 1.25,
  throttled: false,
  oomKills: 0,
  diskUsedGb: 6,
  diskLimitGb: 20,
  ...overrides,
})

const idleFlags = { starting: false, stopping: false, resizing: false, waiting: false }

describe('podDiskGrowOptionsOf', () => {
  it('offers only sizes above the current disk', () => {
    expect(podDiskGrowOptionsOf({ limitGb: 30 })).toEqual([40, 60, 80, 100])
    expect(podDiskGrowOptionsOf({ limitGb: 100 })).toEqual([])
  })
})

describe('podDiskGrowingGbOf', () => {
  it('reports a pending disk only when it is bigger than the current one', () => {
    expect(podDiskGrowingGbOf({ limitGb: 20, pendingGb: 40 })).toBe(40)
    expect(podDiskGrowingGbOf({ limitGb: 40, pendingGb: 40 })).toBeUndefined()
    expect(podDiskGrowingGbOf({ limitGb: undefined, pendingGb: 40 })).toBeUndefined()
  })
})

describe('podCanResize', () => {
  it('refuses while starting or stopped', () => {
    expect(podCanResize(EPodState.Running)).toBe(true)
    expect(podCanResize(EPodState.Parked)).toBe(true)
    expect(podCanResize(EPodState.Starting)).toBe(false)
    expect(podCanResize(EPodState.Stopped)).toBe(false)
    expect(podCanResize(EPodState.Failed)).toBe(false)
  })
})

describe('podShapeOptionsOf', () => {
  const small = { vcpus: 2, memoryGb: 4 }
  const medium = { vcpus: 4, memoryGb: 8 }
  const large = { vcpus: 8, memoryGb: 64 }

  it('disables a shape with a reason but never the current one', () => {
    const options = podShapeOptionsOf({
      shapes: [small, medium],
      unavailable: [
        { shape: medium, reason: 'Sold out' },
        { shape: small, reason: 'ignored for the current shape' },
      ],
      current: small,
    })
    expect(options.map((option) => [option.key, option.disabled, option.reason])).toEqual([
      ['2x4', false, undefined],
      ['4x8', true, 'Sold out'],
    ])
  })

  it('adds the current shape, the pending shape and unavailable shapes that are not offered', () => {
    const options = podShapeOptionsOf({
      shapes: [small],
      unavailable: [{ shape: large, reason: 'No capacity' }],
      current: medium,
      pending: { vcpus: 4, memoryGb: 16 },
    })
    expect(options.map((option) => option.label)).toEqual([
      '2 vCPU, 4 GB',
      '4 vCPU, 16 GB',
      '4 vCPU, 8 GB',
      '8 vCPU, 64 GB',
    ])
    expect(options.at(-1)).toMatchObject({ disabled: true, reason: 'No capacity' })
  })
})

describe('pod power text', () => {
  it('names the state and the power action', () => {
    expect(podStateTextOf({ state: EPodState.Running, ...idleFlags })).toBe('Running')
    expect(podStateTextOf({ state: EPodState.Parked, ...idleFlags })).toBe('Sleeping')
    expect(podStateTextOf({ state: EPodState.Resuming, ...idleFlags })).toBe('Starting')
    expect(podStateTextOf({ state: EPodState.Running, ...idleFlags, stopping: true })).toBe(
      'Stopping',
    )
    expect(podStateTextOf({ state: EPodState.Running, ...idleFlags, waiting: true })).toBe(
      'Waiting for idle',
    )
    expect(podPowerLabelOf({ state: EPodState.Running, ...idleFlags })).toBe('Stop pod')
    expect(podPowerLabelOf({ state: EPodState.Stopped, ...idleFlags })).toBe('Start pod')
    expect(podPowerLabelOf({ state: EPodState.Starting, ...idleFlags })).toBe('Starting pod')
  })

  it('names a state Agent37 has not reported', () => {
    expect(podStateTextOf({ state: EPodState.Unknown, ...idleFlags })).toBe('Unknown')
    expect(podPowerLabelOf({ state: EPodState.Unknown, ...idleFlags })).toBe('Start pod')
    expect(podPowerBusyOf({ state: EPodState.Unknown, ...idleFlags })).toBe(false)
  })

  it('names a failed start and offers the retry it needs', () => {
    expect(podStateTextOf({ state: EPodState.Failed, ...idleFlags })).toBe(
      "Agent37 couldn't start this pod",
    )
    expect(podPowerLabelOf({ state: EPodState.Failed, ...idleFlags })).toBe('Retry')
    expect(podPowerBusyOf({ state: EPodState.Failed, ...idleFlags })).toBe(false)
    expect(podStateTextOf({ state: EPodState.Failed, ...idleFlags, starting: true })).toBe(
      'Starting',
    )
    expect(podStartFailedBodyOf('Agent37 timed out.')).toBe(
      'Agent37 timed out. Your files are safe.',
    )
  })

  it('is busy while a power change or resize is in flight', () => {
    expect(podPowerBusyOf({ state: EPodState.Running, ...idleFlags })).toBe(false)
    expect(podPowerBusyOf({ state: EPodState.Running, ...idleFlags, resizing: true })).toBe(true)
    expect(podPowerBusyOf({ state: EPodState.Resuming, ...idleFlags })).toBe(true)
  })
})

describe('podUsageOf', () => {
  const base = {
    state: EPodState.Running,
    shape: { vcpus: 4, memoryGb: 8 },
    diskGb: 20,
    unavailable: false,
  }

  it('labels CPU, RAM and disk from the latest sample', () => {
    const usage = podUsageOf({ ...base, series: [sample({ t: 0, cpu: 10 }), sample()] })
    expect(usage.sampling).toBe(true)
    expect(usage.diskLimitGb).toBe(20)
    expect(usage.rows.map((row) => [row.key, row.value])).toEqual([
      ['cpu', '42%'],
      ['ram', '1.3 / 8 GB'],
      ['disk', '6 / 20 GB'],
    ])
    expect(usage.rows[0]?.points).toEqual([
      { at: 0, percent: 10 },
      { at: 1, percent: 42.4 },
    ])
    expect(usage.rows[1]?.points[1]?.percent).toBeCloseTo(15.625)
    expect(usage.rows[2]?.points).toEqual([
      { at: 0, percent: 30 },
      { at: 1, percent: 30 },
    ])
  })

  it('shows only limits while the pod sleeps', () => {
    const usage = podUsageOf({ ...base, state: EPodState.Parked, series: [sample()] })
    expect(usage.sampling).toBe(false)
    expect(usage.idleText).toBe('Asleep')
    expect(usage.rows.map((row) => row.value)).toEqual(['—', '— / 8 GB', '— / 20 GB'])
  })

  it('falls back to the declared disk size and flags unavailable usage', () => {
    const usage = podUsageOf({ ...base, series: [], unavailable: true })
    expect(usage.sampling).toBe(false)
    expect(usage.idleText).toBe('Usage unavailable')
    expect(usage.rows[2]?.value).toBe('— / 20 GB')
    expect(usage.diskLimitGb).toBe(20)
    expect(podUsageOf({ ...base, series: [], diskGb: undefined }).rows[2]?.value).toBe('—')
  })

  it('reports throttling and memory kills of the latest sample', () => {
    const quiet = podUsageOf({ ...base, series: [sample()] })
    expect(quiet.throttled).toBe(false)
    expect(quiet.oomLabel).toBeNull()
    const loud = podUsageOf({
      ...base,
      series: [sample({ throttled: true, oomKills: 1, oomEvents: 3 })],
    })
    expect(loud.throttled).toBe(true)
    expect(loud.oomLabel).toBe('3 out-of-memory kills')
  })

  it('clamps percents to a full bar', () => {
    const usage = podUsageOf({ ...base, series: [sample({ cpu: 250, ramGb: 20 })] })
    expect(usage.rows[0]?.points).toEqual([{ at: 1, percent: 100 }])
    expect(usage.rows[1]?.points).toEqual([{ at: 1, percent: 100 }])
  })
})
