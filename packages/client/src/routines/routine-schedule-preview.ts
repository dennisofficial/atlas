import { cronOf, isKnownTimezone, nextOccurrencesOf, scheduleSummaryOf } from './routine-schedule'

export enum ESchedulePreview {
  UnknownCron = 'unknown-cron',
  UnknownTimezone = 'unknown-timezone',
  Ready = 'ready',
}

export type SchedulePreview =
  | { kind: ESchedulePreview.UnknownCron }
  | { kind: ESchedulePreview.UnknownTimezone; message: string }
  | {
      kind: ESchedulePreview.Ready
      summary: string
      occurrences: readonly string[]
      runsPerDay: number
    }

const PREVIEW_RUN_COUNT = 3

export const schedulePreviewOf = (args: {
  cron: string
  timezone: string
  from: number
  count?: number
}): SchedulePreview => {
  const parsed = cronOf(args.cron)
  if (parsed === null) return { kind: ESchedulePreview.UnknownCron }
  if (!isKnownTimezone(args.timezone)) {
    return {
      kind: ESchedulePreview.UnknownTimezone,
      message:
        args.timezone === ''
          ? 'Give the routine a timezone, like Europe/London'
          : `Unknown timezone: ${args.timezone}`,
    }
  }
  return {
    kind: ESchedulePreview.Ready,
    summary: `${scheduleSummaryOf(args.cron)}, ${args.timezone}`,
    occurrences: nextOccurrencesOf({
      cron: args.cron,
      timeZone: args.timezone,
      from: args.from,
      count: args.count ?? PREVIEW_RUN_COUNT,
    }),
    runsPerDay: parsed.hours.length * parsed.minutes.length,
  }
}
