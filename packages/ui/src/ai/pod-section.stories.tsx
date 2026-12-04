import type { Meta, StoryObj } from '@storybook/react'
import { useEffect, useState } from 'react'

import { EPodAction, PodSection, type PodSectionProps, type PodMetricsSample } from './pod-section'
import { clamp } from './pod-metrics-model'
import {
  nextPodSample,
  POD_SAMPLE_MS,
  POD_SECTION_SHAPES,
  POD_SECTION_SMALL_SHAPES,
  POD_SECTION_UNAVAILABLE,
} from './pod-metrics.fixtures'
import { EPodState } from './pod-status'

const SERIES_END_AT = Date.parse('2026-11-21T14:41:00Z')
const DISK_LIMIT_GB = 20
const DISK_FULL_LIMIT_GB = 100
const SMALL_SHAPE = { vcpus: 2, memoryGb: 4 }
const SMALL_SHAPE_MAX_DISK_GB = 60

function storySeriesOf({
  samples,
  spikeAt,
  disk,
}: {
  samples: number
  spikeAt: number
  disk?: { usedGb: number; limitGb: number } | undefined
}): readonly PodMetricsSample[] {
  const start = SERIES_END_AT - (samples - 1) * POD_SAMPLE_MS
  return Array.from({ length: samples }, (_, index) => {
    const spike = index === spikeAt ? 1 : 0
    const share = samples <= 1 ? 0 : index / (samples - 1)
    return {
      t: start + index * POD_SAMPLE_MS,
      cpu: clamp({
        value: 9 + 4 * Math.sin(index / 3.5) + 1.6 * Math.sin(index / 1.3) + spike * 26,
        min: 3,
        max: 95,
      }),
      ramGb: clamp({
        value: 1.7 + 0.05 * Math.sin(index / 9) + 0.012 * Math.sin(index / 2.2) + spike * 0.1,
        min: 1.62,
        max: 1.86,
      }),
      ...(disk === undefined
        ? {}
        : { diskUsedGb: disk.usedGb + share * 3.2, diskLimitGb: disk.limitGb }),
    }
  })
}

const STORY_SHAPE = { vcpus: 4, memoryGb: 8 }

const RUNNING_SERIES = storySeriesOf({ samples: 300, spikeAt: 220 })
const RECENT_SERIES = storySeriesOf({ samples: 100, spikeAt: 62 })
const FRESH_SERIES = storySeriesOf({ samples: 20, spikeAt: 14 })
const DISK_SERIES = storySeriesOf({
  samples: 300,
  spikeAt: 220,
  disk: { usedGb: 11, limitGb: DISK_LIMIT_GB },
})
const DISK_FULL_SERIES = storySeriesOf({
  samples: 300,
  spikeAt: 220,
  disk: { usedGb: 11, limitGb: DISK_FULL_LIMIT_GB },
})

const DISK_ON_SMALL_SHAPE_SERIES = storySeriesOf({
  samples: 300,
  spikeAt: 220,
  disk: { usedGb: 11, limitGb: 40 },
})

const smallShapeDiskReasonOf = (diskGb: number): string | undefined =>
  diskGb > SMALL_SHAPE_MAX_DISK_GB
    ? 'Needs 4 vCPU, 8 GB or larger. 2 vCPU, 4 GB holds at most 60 GB.'
    : undefined

interface PodSectionStoryArgs extends PodSectionProps {
  live: boolean
}

function useLiveSeries({
  initial,
  live,
}: {
  initial: readonly PodMetricsSample[]
  live: boolean
}): readonly PodMetricsSample[] {
  const [series, setSeries] = useState(initial)
  useEffect(() => {
    if (!live) return
    const timer = setInterval(() => {
      setSeries((previous) => [...previous.slice(1), nextPodSample({ series: previous })])
    }, POD_SAMPLE_MS)
    return () => clearInterval(timer)
  }, [live])
  return series
}

function Stage({ live, ...props }: PodSectionStoryArgs) {
  const series = useLiveSeries({ initial: props.series, live })
  return (
    <div className="w-80 rounded-xl border border-border bg-background p-3">
      <PodSection {...props} series={series} />
    </div>
  )
}

const meta = {
  title: 'AI/Pod section',
  args: {
    live: false,
    state: EPodState.Running,
    shape: STORY_SHAPE,
    shapes: POD_SECTION_SHAPES,
    series: RUNNING_SERIES,
    throttled: false,
    oomKills: 0,
    onStart: () => {},
    onStop: () => {},
    onResize: () => {},
    onGrowDisk: () => {},
  },
  parameters: { layout: 'centered' },
  render: (args) => <Stage {...args} />,
} satisfies Meta<PodSectionStoryArgs>

export default meta

type Story = StoryObj<typeof meta>

export const Running: Story = {}

export const Recent: Story = { args: { series: RECENT_SERIES } }

export const FreshPod: Story = { args: { series: FRESH_SERIES } }

export const RunningLive: Story = { args: { live: true } }

export const Throttled: Story = { args: { throttled: true, oomKills: 2 } }

export const WithDisk: Story = { args: { series: DISK_SERIES } }

export const DiskGrow: Story = { args: { series: DISK_SERIES, diskGrow: true } }

export const DiskAtMaximum: Story = { args: { series: DISK_FULL_SERIES, diskGrow: true } }

export const Resizing: Story = { args: { pendingShape: { vcpus: 8, memoryGb: 64 } } }

export const WaitingForIdle: Story = {
  args: {
    pendingShape: { vcpus: 8, memoryGb: 64 },
    resizeWaiting: true,
  },
}

export const ResizeFailed: Story = {
  args: {
    retryShape: { vcpus: 8, memoryGb: 64 },
    resizeError: 'The pod did not come back in time',
  },
}

export const DiskAboveShapeMax: Story = {
  args: {
    shape: SMALL_SHAPE,
    series: DISK_ON_SMALL_SHAPE_SERIES,
    diskGrow: true,
    diskUnavailableReasonOf: smallShapeDiskReasonOf,
  },
}

export const ResizeFailedDiskAboveShapeMax: Story = {
  args: {
    ...DiskAboveShapeMax.args,
    retryShape: SMALL_SHAPE,
    resizeError: 'Disk for the 2 vCPU / 4 GB shape must be a whole number between 2 and 60 GB.',
  },
}

export const ShapeUnavailable: Story = {
  args: {
    shape: { vcpus: 4, memoryGb: 8 },
    shapes: POD_SECTION_SMALL_SHAPES,
    unavailable: POD_SECTION_UNAVAILABLE,
  },
}

export const ShapeBelowDisk: Story = {
  args: {
    shape: { vcpus: 4, memoryGb: 8 },
    series: DISK_FULL_SERIES,
    unavailable: [
      {
        shape: SMALL_SHAPE,
        reason: 'Holds at most 60 GB of disk. This pod has 80 GB.',
      },
    ],
    defaultSizeMenuOpen: true,
  },
}

export const Sleeping: Story = { args: { state: EPodState.Parked } }

export const Stopped: Story = { args: { state: EPodState.Stopped } }

export const Starting: Story = { args: { state: EPodState.Starting } }

export const StartingUp: Story = { args: { starting: true } }

export const Stopping: Story = { args: { stopping: true } }

export const StopFailed: Story = {
  args: { powerError: 'The agent turn did not stop within 2 minutes.' },
}

export const StartFailed: Story = {
  args: {
    state: EPodState.Failed,
    failedTitle: "Agent37 couldn't start this pod",
    powerFailure:
      'The operation timed out before the instance was ready. Try again, and contact support if it persists. Your files are safe.',
  },
}

export const StartSlow: Story = {
  args: {
    state: EPodState.Starting,
    startHint: 'Agent37 is still starting the pod. This is taking longer than usual.',
  },
}

export const StopConfirm: Story = { args: { confirmAction: EPodAction.Stop } }

export const SizeMenuOpenAgent37: Story = { args: { defaultSizeMenuOpen: true } }

export const SizeMenuOpenShapeUnavailable: Story = {
  args: {
    shape: { vcpus: 4, memoryGb: 8 },
    shapes: POD_SECTION_SMALL_SHAPES,
    unavailable: POD_SECTION_UNAVAILABLE,
    defaultSizeMenuOpen: true,
  },
}
