export enum EPodPowerPhase {
  Unknown = 'unknown',
  Starting = 'starting',
  Running = 'running',
  Stopping = 'stopping',
  Asleep = 'asleep',
  Failed = 'failed',
}

export type PodPowerFacts = {
  sandboxStatus: string | undefined
  sandboxStatusAt: string | undefined
  sandboxStatusReason: string | null
  parkError: string | null
}

export type PodPower = { phase: EPodPowerPhase; since?: string; error?: string }

const PHASE_OF_SANDBOX_STATUS: Readonly<Record<string, EPodPowerPhase>> = {
  waking: EPodPowerPhase.Starting,
  starting: EPodPowerPhase.Starting,
  restarting: EPodPowerPhase.Starting,
  provisioning: EPodPowerPhase.Starting,
  running: EPodPowerPhase.Running,
  updating: EPodPowerPhase.Running,
  stopping: EPodPowerPhase.Stopping,
  deleting: EPodPowerPhase.Stopping,
  sleeping: EPodPowerPhase.Asleep,
  stopped: EPodPowerPhase.Asleep,
  deleted: EPodPowerPhase.Asleep,
  failed: EPodPowerPhase.Failed,
  error: EPodPowerPhase.Failed,
}

const FAILED_START_STATUSES: ReadonlySet<string> = new Set(['waking', 'starting'])

const failedStartOf = (facts: PodPowerFacts): boolean =>
  facts.sandboxStatus !== undefined &&
  facts.sandboxStatusReason !== null &&
  FAILED_START_STATUSES.has(facts.sandboxStatus)

const phaseOf = (facts: PodPowerFacts): EPodPowerPhase => {
  if (facts.sandboxStatus === undefined) return EPodPowerPhase.Unknown
  if (failedStartOf(facts)) return EPodPowerPhase.Failed
  return PHASE_OF_SANDBOX_STATUS[facts.sandboxStatus] ?? EPodPowerPhase.Unknown
}

export const podPowerOf = (facts: PodPowerFacts): PodPower => ({
  phase: phaseOf(facts),
  ...(facts.sandboxStatusAt === undefined ? {} : { since: facts.sandboxStatusAt }),
  ...(facts.parkError === null ? {} : { error: facts.parkError }),
})
