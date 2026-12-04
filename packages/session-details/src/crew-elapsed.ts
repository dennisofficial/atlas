import { formatElapsed } from '@dltech/atlas-client/transcript'

export const CREW_CLOCK_TICK_MS = 1000

export const crewClockRunsOf = (rows: readonly { endedAt?: string | undefined }[]): boolean =>
  rows.some((row) => row.endedAt === undefined)

export const crewElapsedOf = (args: {
  startedAt: string
  endedAt: string | undefined
  now: number
}): string | null => {
  const started = Date.parse(args.startedAt)
  if (Number.isNaN(started)) return null
  const end = args.endedAt === undefined ? args.now : Date.parse(args.endedAt)
  if (Number.isNaN(end)) return null
  return formatElapsed(Math.max(0, end - started))
}
