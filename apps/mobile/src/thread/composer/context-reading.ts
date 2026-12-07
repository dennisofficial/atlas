import { contextPercentOf } from '@dltech/atlas-client/session'
import {
  type AccountUsage,
  type ContextToneThresholds,
  contextToneCaptionOf,
  contextToneOf,
  EContextTone,
  EMeterBand,
  formatCountdown,
  formatUtilization,
  planUsageReadingsOf,
  WINDOW_LONG,
} from '@dltech/atlas-core'
import type { UsageReportDto } from '@dltech/atlas-protocol'

export type ContextMeter = {
  used: number | null
  window: number | null
}

export enum EPopoverTone {
  Foreground = 'foreground',
  Muted = 'muted',
  Warning = 'warning',
  Destructive = 'destructive',
}

export type PopoverMeter = {
  key: string
  label: string
  value: string
  fraction: number
  detail: string | null
  tone: EPopoverTone
}

export type PopoverSection = {
  key: string
  title: string | null
  meters: readonly PopoverMeter[]
}

export type ContextRingProps = {
  context: ContextMeter | null
  usage: UsageReportDto | null
}

const TONE_OF_CONTEXT: Record<EContextTone, EPopoverTone> = {
  [EContextTone.Unknown]: EPopoverTone.Muted,
  [EContextTone.Neutral]: EPopoverTone.Foreground,
  [EContextTone.Warning]: EPopoverTone.Warning,
  [EContextTone.Danger]: EPopoverTone.Destructive,
}

const TONE_OF_BAND: Record<EMeterBand, EPopoverTone> = {
  [EMeterBand.Unknown]: EPopoverTone.Muted,
  [EMeterBand.Normal]: EPopoverTone.Foreground,
  [EMeterBand.Warn]: EPopoverTone.Warning,
  [EMeterBand.Hot]: EPopoverTone.Destructive,
  [EMeterBand.Red]: EPopoverTone.Destructive,
  [EMeterBand.Spent]: EPopoverTone.Destructive,
}

export const ringPercentOf = (context: ContextMeter | null): number | null =>
  context === null ? null : contextPercentOf({ used: context.used, window: context.window })

export const ringToneOf = ({
  context,
  thresholds,
}: {
  context: ContextMeter | null
  thresholds: ContextToneThresholds
}): EPopoverTone =>
  TONE_OF_CONTEXT[
    contextToneOf({ used: context?.used ?? null, window: context?.window ?? null, ...thresholds })
  ]

export const contextLabelOf = (context: ContextMeter | null): string => {
  const percent = ringPercentOf(context)
  return percent === null ? 'Context not measured yet' : `Context ${percent}%`
}

export const shownUsageOf = (usage: UsageReportDto | null): AccountUsage | null =>
  usage === null || usage.metered === false ? null : usage

const fractionOf = (percent: number | null): number =>
  percent === null ? 0 : Math.min(1, Math.max(0, percent / 100))

const contextMeterOf = ({
  context,
  thresholds,
}: {
  context: ContextMeter | null
  thresholds: ContextToneThresholds
}): PopoverMeter => {
  const percent = ringPercentOf(context)
  const caption = contextToneCaptionOf({
    used: context?.used ?? null,
    window: context?.window ?? null,
    ...thresholds,
  })
  return {
    key: 'context',
    label: 'Context window',
    value: percent === null ? '—' : `${percent}%`,
    fraction: fractionOf(percent),
    detail: caption ?? 'Not measured yet',
    tone: ringToneOf({ context, thresholds }),
  }
}

const resetDetailOf = (args: { resetsAt: string | null; now: number }): string | null => {
  const countdown = formatCountdown(args)
  if (countdown === '') return null
  return countdown === 'now' ? 'Resets now' : `Resets in ${countdown}`
}

const usageMetersOf = (args: { usage: AccountUsage; now: number }): readonly PopoverMeter[] =>
  planUsageReadingsOf(args.usage).map((reading) => ({
    key: reading.kind,
    label: `${WINDOW_LONG[reading.kind]} limit`,
    value: formatUtilization(reading.utilization),
    fraction: fractionOf(reading.utilization),
    detail: resetDetailOf({ resetsAt: args.usage[reading.kind]?.resetsAt ?? null, now: args.now }),
    tone: TONE_OF_BAND[reading.band],
  }))

export const popoverSectionsOf = ({
  context,
  thresholds,
  usage,
  now,
}: {
  context: ContextMeter | null
  thresholds: ContextToneThresholds
  usage: AccountUsage | null
  now: number
}): readonly PopoverSection[] => {
  const contextSection: PopoverSection = {
    key: 'context',
    title: null,
    meters: [contextMeterOf({ context, thresholds })],
  }
  if (usage === null) return [contextSection]
  return [
    contextSection,
    { key: 'plan', title: 'Plan usage', meters: usageMetersOf({ usage, now }) },
  ]
}
