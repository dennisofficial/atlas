'use client'

import { useEffect, useMemo, useState } from 'react'

import { EPodPowerPhase, openSandboxWakeOf } from '@dltech/atlas-core'
import {
  POD_START_FAILED_TITLE,
  podStartFactsOf,
  podStartHintOf,
} from '@dltech/atlas-client/transcript'
import {
  declaredPodStateOf,
  EPodState,
  podBusyOfView,
  podDiskBasisGbOf,
  podDiskUnavailableReasonOf,
  podSectionViewOf,
  podUnavailableShapesOf,
  type PodMetricsSample,
  type PodSectionView,
  type PodShape,
} from '@dltech/atlas-session-details'
import { EPodAction, PodSection, type PodSectionProps } from '@dltech/atlas-ui/ai/pod-section'
import { EPodState as EUiPodState } from '@dltech/atlas-ui/ai/pod-status-chip'

import { POD_RESTART_BODY, ResizeBusyDialog } from '@/features/pods/pod-resize-confirmation'
import { useNow } from '@/features/threads/data/use-now'

import { usePodMetrics } from '../../data/use-pod-metrics'
import { usePodPower, type PodPower } from '../../data/use-pod-power'
import { useSessionPaneValue } from '../pane-value'
import { SectionHead } from './rows'
import { useSessionPodResize } from './use-session-pod-resize'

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

const UI_POD_STATE: Record<EPodState, EUiPodState> = {
  [EPodState.Starting]: EUiPodState.Starting,
  [EPodState.Running]: EUiPodState.Running,
  [EPodState.Resuming]: EUiPodState.Resuming,
  [EPodState.Parked]: EUiPodState.Parked,
  [EPodState.Stopped]: EUiPodState.Stopped,
  [EPodState.Failed]: EUiPodState.Failed,
  [EPodState.Unknown]: EUiPodState.Unknown,
}

const sectionOf = (props: PodPaneSectionProps): PodSectionProps => {
  const latest = props.series.at(-1)
  const diskBasisGb = podDiskBasisGbOf({
    diskGb: props.diskGb,
    sampleLimitGb: latest?.diskLimitGb,
    failed: props.resizeError !== undefined,
  })
  return {
    state: UI_POD_STATE[props.state],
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
    powerFailure: props.powerFailure,
    failedTitle: POD_START_FAILED_TITLE,
    startHint: props.startHint,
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
  const { sessionId, view, status, events, podSizeRequest, consumePodSizeRequest } =
    useSessionPaneValue()
  const [sizeMenuOpen, setSizeMenuOpen] = useState(false)
  const handleSizeMenuOpenChange = (open: boolean) => setSizeMenuOpen(open)
  useEffect(() => {
    if (podSizeRequest === 0) return
    consumePodSizeRequest()
    document.querySelector('[data-session-pod]')?.scrollIntoView({ block: 'nearest' })
    setSizeMenuOpen(true)
  }, [podSizeRequest, consumePodSizeRequest])
  const openWake = useMemo(() => openSandboxWakeOf(events), [events])
  const now = useNow(openWake !== undefined)
  const section = podSectionViewOf({
    pod: status?.pod,
    live: status?.lease.live ?? false,
    sandbox: status?.sandbox,
    startHint: podStartHintOf({ pod: podStartFactsOf(status), openWake, now }),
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
