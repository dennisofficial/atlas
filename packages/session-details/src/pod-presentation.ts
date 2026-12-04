import { podShapeEquals, podShapeLabel } from '@dltech/atlas-core'

import type { PodMetricsSample } from './pod-metrics-series'
import type { PodShape, UnavailablePodShape } from './pod-shapes'
import { EPodState } from './pod-state'

export const POD_DISK_GROW_SIZES: readonly number[] = [30, 40, 60, 80, 100]

export const podDiskGrowOptionsOf = (args: { limitGb: number }): number[] => {
  const currentGb = Math.round(args.limitGb)
  return POD_DISK_GROW_SIZES.filter((size) => size > currentGb)
}

export const podDiskGrowingGbOf = (args: {
  limitGb: number | undefined
  pendingGb: number | undefined
}): number | undefined => {
  if (args.limitGb === undefined || args.pendingGb === undefined) return undefined
  return Math.round(args.pendingGb) > Math.round(args.limitGb) ? args.pendingGb : undefined
}

export const POD_START_FAILED_TITLE = "Agent37 couldn't start this pod"
export const POD_FILES_SAFE = 'Your files are safe.'

export const podStartFailedBodyOf = (reason: string): string => `${reason} ${POD_FILES_SAFE}`

export const podCanResize = (state: EPodState): boolean =>
  state !== EPodState.Starting && state !== EPodState.Stopped && state !== EPodState.Failed

export const podShapeKey = (shape: PodShape): string => `${shape.vcpus}x${shape.memoryGb}`

export type PodShapeOption = {
  key: string
  label: string
  shape: PodShape
  disabled: boolean
  reason?: string | undefined
}

const sameShape = (left: PodShape, right: PodShape): boolean => podShapeEquals({ left, right })

export const podShapeOptionsOf = (args: {
  shapes: readonly PodShape[]
  unavailable: readonly UnavailablePodShape[]
  current: PodShape
  pending?: PodShape | undefined
}): PodShapeOption[] => {
  const { unavailable, current, pending } = args
  const withPending =
    pending === undefined || args.shapes.some((shape) => sameShape(shape, pending))
      ? args.shapes
      : [...args.shapes, pending]
  const offered = withPending.some((shape) => sameShape(shape, current))
    ? [...withPending]
    : [...withPending, current]
  const reasonOf = (shape: PodShape): string | undefined =>
    sameShape(shape, current)
      ? undefined
      : unavailable.find((entry) => sameShape(entry.shape, shape))?.reason
  const optionOf = (shape: PodShape): PodShapeOption => {
    const reason = reasonOf(shape)
    return {
      key: podShapeKey(shape),
      label: podShapeLabel(shape),
      shape,
      disabled: reason !== undefined,
      reason,
    }
  }
  const missing = unavailable.filter(
    (entry) => !offered.some((shape) => sameShape(shape, entry.shape)),
  )
  return [
    ...offered.map(optionOf),
    ...missing.map((entry) => ({
      key: podShapeKey(entry.shape),
      label: podShapeLabel(entry.shape),
      shape: entry.shape,
      disabled: true,
      reason: entry.reason,
    })),
  ]
}

export const podStateTextOf = (args: {
  state: EPodState
  starting: boolean
  stopping: boolean
  resizing: boolean
  waiting: boolean
}): string => {
  if (args.waiting) return 'Waiting for idle'
  if (args.resizing) return 'Resizing'
  if (args.stopping) return 'Stopping'
  if (args.starting) return 'Starting'
  if (args.state === EPodState.Running) return 'Running'
  if (args.state === EPodState.Parked) return 'Sleeping'
  if (args.state === EPodState.Stopped) return 'Stopped'
  if (args.state === EPodState.Failed) return POD_START_FAILED_TITLE
  if (args.state === EPodState.Unknown) return 'Unknown'
  return 'Starting'
}

const wakingOf = (state: EPodState): boolean =>
  state === EPodState.Starting || state === EPodState.Resuming

export const podPowerBusyOf = (args: {
  state: EPodState
  starting: boolean
  stopping: boolean
  resizing: boolean
  waiting: boolean
}): boolean =>
  args.starting || args.stopping || args.resizing || args.waiting || wakingOf(args.state)

export const podPowerLabelOf = (args: {
  state: EPodState
  starting: boolean
  stopping: boolean
  resizing: boolean
  waiting: boolean
}): string => {
  if (args.waiting) return 'Waiting to resize pod'
  if (args.resizing) return 'Resizing pod'
  if (args.stopping) return 'Stopping pod'
  if (args.starting || wakingOf(args.state)) return 'Starting pod'
  if (args.state === EPodState.Failed) return 'Retry'
  return args.state === EPodState.Running ? 'Stop pod' : 'Start pod'
}

export type PodUsageKey = 'cpu' | 'ram' | 'disk'

export type PodUsagePoint = {
  at: number
  percent: number
}

export type PodUsageRow = {
  key: PodUsageKey
  label: string
  value: string
  points: PodUsagePoint[]
}

export type PodUsage = {
  rows: PodUsageRow[]
  diskLimitGb: number | undefined
  sampling: boolean
  idleText: string
  throttled: boolean
  oomLabel: string | null
}

const GB_DECIMALS = 10

const clampPercent = (value: number): number => Math.min(Math.max(value, 0), 100)

export const podGigabytesOf = (gb: number): string => {
  const rounded = Math.round(gb * GB_DECIMALS) / GB_DECIMALS
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

const usedOfLimit = (args: { usedGb: number; limitGb: number }): string =>
  `${podGigabytesOf(args.usedGb)} / ${podGigabytesOf(args.limitGb)} GB`

const diskOf = (
  series: readonly PodMetricsSample[],
): { usedGb: number; limitGb: number } | undefined => {
  const sample = series.at(-1)
  if (sample?.diskUsedGb === undefined) return undefined
  if (sample.diskLimitGb === undefined || sample.diskLimitGb <= 0) return undefined
  return { usedGb: sample.diskUsedGb, limitGb: sample.diskLimitGb }
}

const oomLabelOf = (sample: PodMetricsSample | undefined): string | null => {
  if (sample === undefined) return null
  const count = sample.oomEvents ?? sample.oomKills
  if (count === 0) return null
  return count === 1 ? '1 out-of-memory kill' : `${count} out-of-memory kills`
}

const idleTextOf = (args: { state: EPodState; unavailable: boolean }): string => {
  if (args.unavailable) return 'Usage unavailable'
  if (args.state === EPodState.Running) return 'No samples'
  if (args.state === EPodState.Parked) return 'Asleep'
  if (args.state === EPodState.Stopped) return 'Stopped'
  if (args.state === EPodState.Failed) return 'Failed'
  if (args.state === EPodState.Unknown) return 'Unknown'
  return 'Starting'
}

const diskPercentOf = (sample: PodMetricsSample): number | undefined => {
  if (sample.diskUsedGb === undefined) return undefined
  if (sample.diskLimitGb === undefined || sample.diskLimitGb <= 0) return 0
  return clampPercent((sample.diskUsedGb / sample.diskLimitGb) * 100)
}

export const podUsageOf = (args: {
  series: readonly PodMetricsSample[]
  state: EPodState
  shape: PodShape
  diskGb: number | undefined
  unavailable: boolean
}): PodUsage => {
  const { series, state, shape, diskGb } = args
  const running = state === EPodState.Running
  const latest = series.at(-1)
  const disk = diskOf(series)
  const diskLimitGb = disk?.limitGb ?? diskGb
  const ramLimitGb = shape.memoryGb
  const cpuValue = running && latest !== undefined ? `${Math.round(latest.cpu)}%` : '—'
  const ramValue =
    running && latest !== undefined
      ? usedOfLimit({ usedGb: latest.ramGb, limitGb: ramLimitGb })
      : `— / ${podGigabytesOf(ramLimitGb)} GB`
  const diskValue =
    disk !== undefined && running
      ? usedOfLimit(disk)
      : diskLimitGb === undefined
        ? '—'
        : `— / ${podGigabytesOf(diskLimitGb)} GB`
  const diskPoints = series.flatMap((s) => {
    const percent = diskPercentOf(s)
    return percent === undefined ? [] : [{ at: s.t, percent }]
  })
  return {
    rows: [
      {
        key: 'cpu',
        label: 'CPU',
        value: cpuValue,
        points: series.map((s) => ({ at: s.t, percent: clampPercent(s.cpu) })),
      },
      {
        key: 'ram',
        label: 'RAM',
        value: ramValue,
        points: series.map((s) => ({
          at: s.t,
          percent: ramLimitGb <= 0 ? 0 : clampPercent((s.ramGb / ramLimitGb) * 100),
        })),
      },
      { key: 'disk', label: 'Disk', value: diskValue, points: diskPoints },
    ],
    diskLimitGb,
    sampling: running && !args.unavailable && series.length > 0,
    idleText: idleTextOf({ state, unavailable: args.unavailable }),
    throttled: latest?.throttled === true,
    oomLabel: oomLabelOf(latest),
  }
}
