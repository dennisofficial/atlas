'use client'

import { AlertDialog } from '#components/alert-dialog'
import { MoonIcon, TriangleAlertIcon, ZapIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { PodDiskSelect, podDiskGrowingGbOf } from './internal/pod-disk-control'
import { EPodAction, PodActionConfirm } from './internal/pod-action-confirm'
import { PodSectionHeader } from './internal/pod-section-header'
import { PodSizeSelect, PodSizeStatus, type PodSizeControlProps } from './internal/pod-size-control'
import { PodUsageSpark } from './internal/pod-spark'
import {
  oomKillsLabelOf,
  oomSignalLabel,
  diskPercentOf,
  formatRam,
  gigabytes,
  podDiskOf,
  podMetricViewOf,
  ramPercentOf,
  type PodMetricsSample,
} from './pod-metrics-model'
import type { PodShape, UnavailablePodShape } from './pod-shapes'
import { canResize, EPodState } from './pod-status'

export { EPodAction } from './internal/pod-action-confirm'
export type { PodMetricsSample } from './pod-metrics-model'
export type { PodShape, UnavailablePodShape } from './pod-shapes'

export interface PodSectionProps {
  defaultSizeMenuOpen?: boolean | undefined
  state: EPodState
  shape: PodShape
  shapes: readonly PodShape[]
  sandboxTypeLabel?: string | undefined
  sandboxTypePerformance?: boolean | undefined
  unavailable?: readonly UnavailablePodShape[] | undefined
  series: readonly PodMetricsSample[]
  usageUnavailable?: boolean | undefined
  pendingShape?: PodShape | undefined
  retryShape?: PodShape | undefined
  resizeWaiting?: boolean | undefined
  resizeError?: string | undefined
  throttled?: boolean | undefined
  oomKills?: number | undefined
  oomEvents?: number | undefined
  commandRamLimitGb?: number | undefined
  diskLimitGb?: number | undefined
  pendingDiskGb?: number | undefined
  diskUnavailableReasonOf?: ((diskGb: number) => string | undefined) | undefined
  starting?: boolean | undefined
  stopping?: boolean | undefined
  powerError?: string | undefined
  powerFailure?: string | undefined
  message?: string | undefined
  confirmAction?: EPodAction | undefined
  defaultActiveIndex?: number | undefined
  sizeMenuOpen?: boolean | undefined
  onSizeMenuOpenChange?: ((open: boolean) => void) | undefined
  onStart?: (() => void) | undefined
  onStop?: (() => void) | undefined
  onResize?: ((shape: PodShape) => void) | undefined
  onResizeNow?: (() => Promise<void>) | undefined
  onCancelResize?: (() => Promise<void>) | undefined
  diskGrow?: boolean | undefined
  onGrowDisk?: ((diskGb: number) => void) | undefined
  onConfirm?: (() => void) | undefined
  onCancel?: (() => void) | undefined
}

const IDLE_TEXT: Record<EPodState, string> = {
  [EPodState.Starting]: 'Starting',
  [EPodState.Running]: 'No samples',
  [EPodState.Resuming]: 'Starting',
  [EPodState.Parked]: 'Asleep',
  [EPodState.Stopped]: 'Stopped',
  [EPodState.Failed]: 'Failed',
}

function PodSeriesRow({
  label,
  value,
  swatch,
  children,
}: {
  label: string
  value: string
  swatch: string
  children?: ReactNode
}) {
  return (
    <div className="flex w-full items-center gap-2">
      <span aria-hidden className={`size-2 shrink-0 rounded-[2px] ${swatch}`} />
      <span className="w-8 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 text-foreground tabular-nums wrap-anywhere">{value}</span>
      {children}
    </div>
  )
}

const SIGNAL_CLASS =
  'flex shrink-0 items-center gap-1 text-[11px] leading-4 animate-in fade-in-0 duration-200 motion-reduce:animate-none'

function ThrottledSignal({ throttled }: { throttled: boolean }) {
  if (!throttled) return null
  return (
    <span data-pod-signal className={`${SIGNAL_CLASS} text-warning`}>
      <ZapIcon aria-hidden className="size-3" />
      Throttled
    </span>
  )
}

function OomSignal(props: { oomEvents?: number | undefined; oomKills: number }) {
  const short = oomKillsLabelOf(props)
  const full = oomSignalLabel(props)
  if (short === null || full === null) return null
  return (
    <span data-pod-signal title={full} className={`${SIGNAL_CLASS} text-destructive`}>
      <TriangleAlertIcon aria-hidden className="size-3" />
      <span aria-hidden>{short}</span>
      <span className="sr-only">{full}</span>
    </span>
  )
}

function PodUsageIdle({ state, unavailable }: { state: EPodState; unavailable: boolean }) {
  if (unavailable)
    return (
      <div
        role="img"
        aria-label="Usage unavailable"
        className="flex h-8 w-full items-center justify-center rounded-md border border-dashed border-border text-[11px] text-muted-foreground"
      >
        Usage unavailable
      </div>
    )
  return (
    <div
      role="img"
      aria-label={
        state === EPodState.Running
          ? 'No live usage yet'
          : `No live usage — pod ${IDLE_TEXT[state].toLowerCase()}`
      }
      className="flex h-8 w-full items-center justify-center gap-1 rounded-md border border-dashed border-border text-[11px] text-muted-foreground"
    >
      <MoonIcon aria-hidden className="size-3" />
      {IDLE_TEXT[state]}
    </div>
  )
}

function diskValueOf({
  disk,
  limitGb,
  running,
}: {
  disk: { usedGb: number; limitGb: number } | undefined
  limitGb: number | undefined
  running: boolean
}): string {
  if (disk === undefined) return limitGb === undefined ? '—' : `— / ${gigabytes(limitGb)} GB`
  if (!running) return `— / ${gigabytes(disk.limitGb)} GB`
  return formatRam(disk)
}

export function PodSection(props: PodSectionProps) {
  const view = podMetricViewOf({
    series: props.series,
    vcpus: props.shape.vcpus,
    ramLimitGb: props.shape.memoryGb,
  })
  const running = props.state === EPodState.Running
  const disk = podDiskOf(props.series)
  const data = props.series.map((sample) => ({
    at: sample.t,
    cpu: sample.cpu,
    ram: ramPercentOf({ sample, limitGb: view.ramLimitGb }),
    ramGb: sample.ramGb,
    disk: sample.diskUsedGb === undefined ? undefined : diskPercentOf({ sample }),
    diskUsedGb: sample.diskUsedGb,
    diskLimitGb: sample.diskLimitGb,
  }))

  const sizeProps: PodSizeControlProps = {
    shape: props.shape,
    shapes: props.shapes,
    unavailable: props.unavailable,
    pendingShape: props.pendingShape,
    retryShape: props.retryShape,
    resizeWaiting: props.resizeWaiting === true,
    resizeError: props.resizeError,
    disabled:
      !canResize(props.state) || props.stopping === true || props.pendingShape !== undefined,
    defaultOpen: props.defaultSizeMenuOpen === true,
    open: props.sizeMenuOpen,
    onOpenChange: props.onSizeMenuOpenChange,
    onResize: props.onResize,
    onResizeNow: props.onResizeNow,
    onCancelResize: props.onCancelResize,
  }

  const ramValue = running ? view.ramLabel : `— / ${view.ramLimitGb} GB`
  const diskLimitGb = disk?.limitGb ?? props.diskLimitGb
  const diskValue = diskValueOf({ disk, limitGb: diskLimitGb, running })
  const sampling = running && props.usageUnavailable !== true && props.series.length > 0
  const diskGrow = props.diskGrow === true
  const growingDiskGb = podDiskGrowingGbOf({ limitGb: diskLimitGb, pendingGb: props.pendingDiskGb })
  const diskSizeGb =
    props.pendingShape === undefined ? (props.diskLimitGb ?? diskLimitGb) : diskLimitGb

  return (
    <div className="flex flex-col gap-2">
      <PodSectionHeader
        state={props.state}
        starting={props.starting === true}
        stopping={props.stopping === true}
        resizing={props.pendingShape !== undefined && props.resizeError === undefined}
        waiting={props.resizeWaiting === true}
        sandboxTypeLabel={props.sandboxTypeLabel}
        sandboxTypePerformance={props.sandboxTypePerformance === true}
        sizeControl={<PodSizeSelect {...sizeProps} />}
        onStart={props.onStart}
        onStop={props.onStop}
      />
      {props.powerError === undefined ? null : (
        <p className="flex items-start gap-1 text-xs text-destructive">
          <TriangleAlertIcon aria-hidden className="mt-0.5 size-3 shrink-0" />
          <span className="min-w-0 flex-1">Could not stop the pod. {props.powerError}</span>
        </p>
      )}
      {props.powerFailure === undefined ? null : (
        <p className="flex items-start gap-1 text-xs text-destructive">
          <TriangleAlertIcon aria-hidden className="mt-0.5 size-3 shrink-0" />
          <span className="min-w-0 flex-1">{props.powerFailure}</span>
        </p>
      )}
      {props.message === undefined || props.powerFailure !== undefined ? null : (
        <p className="text-xs text-muted-foreground">{props.message}</p>
      )}
      {sampling ? (
        <PodUsageSpark
          data={data}
          limitGb={view.ramLimitGb}
          defaultActiveIndex={props.defaultActiveIndex}
        />
      ) : (
        <PodUsageIdle state={props.state} unavailable={props.usageUnavailable === true} />
      )}
      <div className="flex flex-col gap-1 text-xs">
        <PodSeriesRow label="CPU" value={running ? view.cpuLabel : '—'} swatch="bg-primary">
          <ThrottledSignal throttled={props.throttled === true} />
        </PodSeriesRow>
        <PodSeriesRow label="RAM" value={ramValue} swatch="bg-muted-foreground">
          <OomSignal oomEvents={props.oomEvents} oomKills={props.oomKills ?? 0} />
        </PodSeriesRow>
        <PodSeriesRow label="Disk" value={diskValue} swatch="bg-chart-2">
          {diskGrow ? (
            <PodDiskSelect
              limitGb={diskSizeGb}
              growingGb={props.resizeError === undefined ? growingDiskGb : undefined}
              disabled={sizeProps.disabled}
              unavailableReasonOf={props.diskUnavailableReasonOf}
              onGrow={props.onGrowDisk}
            />
          ) : null}
        </PodSeriesRow>
      </div>
      <div className="pl-4 empty:hidden">
        <PodSizeStatus {...sizeProps} />
      </div>
      {props.confirmAction === undefined ? null : (
        <AlertDialog open>
          <PodActionConfirm
            action={props.confirmAction}
            onConfirm={props.onConfirm}
            onCancel={props.onCancel}
          />
        </AlertDialog>
      )}
    </div>
  )
}
