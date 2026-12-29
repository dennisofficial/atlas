export const SANDBOX_STATUS_STALE_AFTER_MS = 20_000

export const SANDBOX_STATUS_READ_WINDOW_MS = 10_000

const TRANSITIONAL_STATUSES: ReadonlySet<string> = new Set(['waking', 'starting', 'stopping'])

const ASLEEP_STATUSES: ReadonlySet<string> = new Set(['sleeping', 'stopped'])

export type SandboxStatusFacts = {
  sandboxStatus: string | null
  sandboxStatusAt: string | null
  wakeRequested: boolean
  now: number
}

const ageOf = (args: { at: string; now: number }): number | undefined => {
  const parsed = Date.parse(args.at)
  return Number.isNaN(parsed) ? undefined : args.now - parsed
}

const transitionStaleOf = (facts: SandboxStatusFacts): boolean => {
  if (facts.sandboxStatusAt === null) return true
  const age = ageOf({ at: facts.sandboxStatusAt, now: facts.now })
  return age === undefined || age > SANDBOX_STATUS_STALE_AFTER_MS
}

export const sandboxStatusIsAsleep = (status: string | null | undefined): boolean =>
  status != null && ASLEEP_STATUSES.has(status)

export const sandboxStatusIsStale = (facts: SandboxStatusFacts): boolean => {
  if (facts.sandboxStatus === null) return false
  if (TRANSITIONAL_STATUSES.has(facts.sandboxStatus)) return transitionStaleOf(facts)
  if (!sandboxStatusIsAsleep(facts.sandboxStatus)) return false
  return facts.wakeRequested
}

export const sandboxStatusIsTransitional = (status: string | null | undefined): boolean =>
  status != null && TRANSITIONAL_STATUSES.has(status)

export const sandboxStatusReadDue = (args: {
  lastReadAt: number | undefined
  now: number
}): boolean =>
  args.lastReadAt === undefined || args.now - args.lastReadAt >= SANDBOX_STATUS_READ_WINDOW_MS
