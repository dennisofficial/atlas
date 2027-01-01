import {
  type Cron,
  CronNeverFiresError,
  minimumGapMinutes,
  nextOccurrenceAfter,
  parseCron,
} from '@dltech/atlas-schedule'

export const MINIMUM_ROUTINE_GAP_MINUTES = 5

export class RoutineInvalidError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RoutineInvalidError'
  }
}

const knownTimezone = (timezone: string): void => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone })
  } catch {
    throw new RoutineInvalidError(`unknown timezone: ${timezone}`)
  }
}

export const checkedCron = ({
  cron,
  timezone,
  once,
}: {
  cron: string
  timezone: string
  once: boolean
}): Cron => {
  const parsed = parseCron(cron)
  if (!parsed.ok) throw new RoutineInvalidError(`cron: ${parsed.reason}`)
  knownTimezone(timezone)
  if (!once && minimumGapMinutes(parsed.cron) < MINIMUM_ROUTINE_GAP_MINUTES) {
    throw new RoutineInvalidError(
      `a routine runs at most every ${MINIMUM_ROUTINE_GAP_MINUTES} minutes`,
    )
  }
  return parsed.cron
}

export const nextRunOf = ({
  cron,
  timezone,
  after,
}: {
  cron: Cron
  timezone: string
  after: Date
}): string => {
  try {
    return nextOccurrenceAfter({ cron, after, timezone }).toISOString()
  } catch (failure) {
    if (failure instanceof CronNeverFiresError) throw new RoutineInvalidError(failure.message)
    throw failure
  }
}
