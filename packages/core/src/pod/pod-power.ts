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
  updating: EPodPowerPhase.Starting,
  stopping: EPodPowerPhase.Stopping,
  deleting: EPodPowerPhase.Stopping,
  sleeping: EPodPowerPhase.Asleep,
  stopped: EPodPowerPhase.Asleep,
  deleted: EPodPowerPhase.Asleep,
  failed: EPodPowerPhase.Failed,
  error: EPodPowerPhase.Failed,
}

const FAILED_STATUSES: ReadonlySet<string> = new Set(['failed', 'error'])

// https://www.agent37.com/docs/agents-api/instances/object.md — Agent37 returns an instance whose
// start it gave up on to `sleeping`, so an asleep instance that carries a reason is the failure;
// any other reason is one it has since moved past.
const ASLEEP_STATUSES: ReadonlySet<string> = new Set(['sleeping', 'stopped'])

const failedAtRest = (facts: PodPowerFacts): boolean =>
  facts.sandboxStatus !== undefined &&
  ASLEEP_STATUSES.has(facts.sandboxStatus) &&
  (facts.sandboxStatusReason ?? '') !== ''

const phaseOf = (facts: PodPowerFacts): EPodPowerPhase => {
  if (facts.sandboxStatus === undefined) return EPodPowerPhase.Unknown
  if (FAILED_STATUSES.has(facts.sandboxStatus)) return EPodPowerPhase.Failed
  if (failedAtRest(facts)) return EPodPowerPhase.Failed
  return PHASE_OF_SANDBOX_STATUS[facts.sandboxStatus] ?? EPodPowerPhase.Unknown
}

export const podPowerOf = (facts: PodPowerFacts): PodPower => ({
  phase: phaseOf(facts),
  ...(facts.sandboxStatusAt === undefined ? {} : { since: facts.sandboxStatusAt }),
  ...(facts.parkError === null ? {} : { error: facts.parkError }),
})
