'use client'

import { useEffect, useState } from 'react'

import { EPodPowerPhase, podBusyFactsOf, podResizeBusyOf, type PodBusy } from '@dltech/atlas-core'
import {
  EPodAction,
  PodSection,
  type PodShape,
  type PodSectionProps,
  type UnavailablePodShape,
} from '@dltech/atlas-ui/ai/pod-section'
import { EPodState } from '@dltech/atlas-ui/ai/pod-status-chip'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'

import { POD_RESTART_BODY, ResizeBusyDialog } from '@/features/pods/pod-resize-confirmation'

import { podChipStatusOf } from '../../data/pod-chip-status'
import type { PodMetricsSample } from '../../data/pod-metrics-series'
import { usePodMetrics } from '../../data/use-pod-metrics'
import { usePodPower, type PodDeclaredState, type PodPower } from '../../data/use-pod-power'
import type { SessionViewModel } from '../../data/session-view-model'
import { useSessionPaneValue } from '../pane-value'
import { SectionHead } from './rows'
import {
  podDiskBasisGbOf,
  podDiskUnavailableReasonOf,
  podUnavailableShapesOf,
} from './pod-disk-limits'
import { useSessionPodResize } from './use-session-pod-resize'

export const podBusyOfView = (args: {
  view: SessionViewModel
  status:
    | {
        state: SessionStatusOutput['state']
        reason?: string | undefined
        setupRunning?: boolean | undefined
      }
    | undefined
}): PodBusy =>
  podResizeBusyOf(
    podBusyFactsOf({
      state: args.status?.state,
      toolName: args.status?.reason,
      setupRunning: args.status?.setupRunning === true,
      shellsRunning: args.view.shells.running,
      servicesRunning: args.view.previews.length,
    }),
  )

export const declaredPodStateOf = (state: EPodState | undefined): PodDeclaredState => {
  if (state === EPodState.Running) return 'running'
  if (state === EPodState.Parked || state === EPodState.Stopped) return 'sleeping'
  return undefined
}

/** The size a session pod runs at until it reports its own. */
export const DEFAULT_POD_SHAPE: PodShape = { vcpus: 2, memoryGb: 4 }

const podShapeOfView = (pod: SessionStatusOutput['pod']): PodShape | undefined => {
  const actual = pod?.shape
  if (actual === undefined) return undefined
  if (actual.memoryGb !== null) return { vcpus: actual.vcpus, memoryGb: actual.memoryGb }
  const desired = pod?.desiredShape
  if (desired !== undefined && desired.vcpus === actual.vcpus) return desired
  return (pod?.sizing?.offered ?? []).find((offered) => offered.vcpus === actual.vcpus)
}

export type PodSectionView = {
  state: EPodState
  shape: PodShape
  shapes: readonly PodShape[]
  unavailable: readonly UnavailablePodShape[]
  diskGb?: number
  pendingDiskGb?: number
  pendingShape?: PodShape
  retryShape?: PodShape
  resizeWaiting?: true
  resizeError?: string
  powerPhase?: EPodPowerPhase
  powerError?: string
}

const powerStateOf = (phase: EPodPowerPhase | undefined): EPodState | undefined => {
  if (phase === EPodPowerPhase.Asleep) return EPodState.Parked
  if (phase === EPodPowerPhase.Starting) return EPodState.Starting
  return undefined
}

export const podSectionViewOf = (args: {
  pod: SessionStatusOutput['pod']
  live: boolean
  sandbox?: SessionStatusOutput['sandbox']
}): PodSectionView => {
  const { pod, live, sandbox } = args
  const power = pod?.power
  const status = podChipStatusOf({ pod: pod ?? { phase: 'steady' }, live, sandbox })
  const state =
    powerStateOf(power?.phase) ?? status?.state ?? (live ? EPodState.Running : EPodState.Parked)
  const offered = pod?.sizing?.offered ?? [DEFAULT_POD_SHAPE]
  const shape = podShapeOfView(pod) ?? pod?.desiredShape ?? offered[0] ?? DEFAULT_POD_SHAPE
  const failed = pod?.phase === 'failed'
  const inFlight = pod?.phase !== 'steady' && !failed
  const pendingShape = inFlight ? pod?.desiredShape : undefined
  const retryShape = failed ? pod?.desiredShape : undefined
  return {
    state,
    shape,
    shapes: offered,
    unavailable: pod?.sizing?.unavailable ?? [],
    ...(pod?.diskGb === undefined ? {} : { diskGb: pod.diskGb }),
    ...(pod?.diskGb === undefined || !inFlight ? {} : { pendingDiskGb: pod.diskGb }),
    ...(pendingShape === undefined ? {} : { pendingShape }),
    ...(retryShape === undefined ? {} : { retryShape }),
    ...(pod?.phase === 'waiting' ? { resizeWaiting: true as const } : {}),
    ...(pod?.error === undefined ? {} : { resizeError: pod.error }),
    ...(power === undefined ? {} : { powerPhase: power.phase }),
    ...(power?.error === undefined ? {} : { powerError: power.error }),
  }
}

export type PodPaneSectionProps = PodSectionView & {
  series: readonly PodMetricsSample[]
  usageUnavailable?: boolean | undefined
  power: PodPower
  sizeMenuOpen?: boolean | undefined
  onSizeMenuOpenChange?: ((open: boolean) => void) | undefined
  onStart: () => void
  onStop: () => void
  onConfirm: () => void
  onCancel: () => void
  onResize: (shape: PodShape) => void
  onResizeNow: () => Promise<void>
  onCancelResize: () => Promise<void>
  onGrowDisk: (diskGb: number) => void
  onDismissResizeError?: (() => void) | undefined
}

const sectionOf = (props: PodPaneSectionProps): PodSectionProps => {
  const latest = props.series.at(-1)
  const diskBasisGb = podDiskBasisGbOf({
    diskGb: props.diskGb,
    sampleLimitGb: latest?.diskLimitGb,
    failed: props.resizeError !== undefined,
  })
  return {
    state: props.state,
    shape: props.shape,
    shapes: props.shapes,
    unavailable: podUnavailableShapesOf({
      reported: props.unavailable,
      offered: props.shapes,
      diskGb: diskBasisGb,
    }),
    pendingShape: props.pendingShape,
    retryShape: props.retryShape,
    resizeWaiting: props.resizeWaiting === true,
    resizeError: props.resizeError,
    series: props.series,
    usageUnavailable: props.usageUnavailable,
    throttled: latest?.throttled,
    oomKills: latest?.oomKills,
    oomEvents: latest?.oomEvents,
    commandRamLimitGb: latest?.commandRamLimitGb,
    diskLimitGb: props.diskGb,
    pendingDiskGb: props.pendingDiskGb,
    diskUnavailableReasonOf: (diskGb) => podDiskUnavailableReasonOf({ shape: props.shape, diskGb }),
    sizeMenuOpen: props.sizeMenuOpen,
    onSizeMenuOpenChange: props.onSizeMenuOpenChange,
    stopping:
      props.power.state.phase === 'sleeping' || props.powerPhase === EPodPowerPhase.Stopping,
    starting: props.power.state.phase === 'waking' || props.powerPhase === EPodPowerPhase.Starting,
    powerError: props.powerError,
    message: props.power.message,
    confirmAction: props.power.state.phase === 'confirm' ? EPodAction.Stop : undefined,
    onStart: props.onStart,
    onStop: props.onStop,
    onResize: props.onResize,
    onResizeNow: props.onResizeNow,
    onCancelResize: props.onCancelResize,
    diskGrow: true,
    onGrowDisk: props.onGrowDisk,
    onConfirm: props.onConfirm,
    onCancel: props.onCancel,
  }
}

export function PodPaneSection(props: PodPaneSectionProps) {
  return (
    <section data-session-pod aria-label="Pod" className="flex flex-col">
      <SectionHead title="Pod" />
      <PodSection {...sectionOf(props)} />
      {props.onDismissResizeError === undefined ? null : (
        <div className="pl-4 pt-1 text-xs">
          <button
            type="button"
            onClick={props.onDismissResizeError}
            className="text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Dismiss
          </button>
        </div>
      )}
    </section>
  )
}

export function SessionPodSection() {
  const { sessionId, view, status, podSizeRequest, consumePodSizeRequest } = useSessionPaneValue()
  const [sizeMenuOpen, setSizeMenuOpen] = useState(false)
  const handleSizeMenuOpenChange = (open: boolean) => setSizeMenuOpen(open)
  useEffect(() => {
    if (podSizeRequest === 0) return
    consumePodSizeRequest()
    document.querySelector('[data-session-pod]')?.scrollIntoView({ block: 'nearest' })
    setSizeMenuOpen(true)
  }, [podSizeRequest, consumePodSizeRequest])
  const section = podSectionViewOf({
    pod: status?.pod,
    live: status?.lease.live ?? false,
    sandbox: status?.sandbox,
  })
  const power = usePodPower({
    sessionId,
    declared: declaredPodStateOf(section.state),
    power: section.powerPhase,
  })
  const running = section.state === EPodState.Running
  const metrics = usePodMetrics({ sessionId, enabled: running })
  const busy = podBusyOfView({ view, status })
  const resize = useSessionPodResize({ sessionId, busy, view: section })
  return (
    <>
      <PodPaneSection
        {...resize.section}
        series={metrics.series}
        usageUnavailable={metrics.unavailable}
        power={power}
        sizeMenuOpen={sizeMenuOpen}
        onSizeMenuOpenChange={handleSizeMenuOpenChange}
        onStart={power.wake}
        onStop={power.sleep}
        onConfirm={power.forceSleep}
        onCancel={power.cancel}
        onResize={resize.handleShape}
        onResizeNow={resize.handleResizeNow}
        onCancelResize={resize.handleCancelResize}
        onGrowDisk={resize.handleGrow}
        onDismissResizeError={resize.failed ? resize.handleDismiss : undefined}
      />
      <ResizeBusyDialog confirmation={resize.shapeConfirmation} body={POD_RESTART_BODY} />
      <ResizeBusyDialog confirmation={resize.diskConfirmation} />
    </>
  )
}
