import { ESessionStatus } from '../record/views/status-types'

const FAILED_STATES: ReadonlySet<ESessionStatus> = new Set([
  ESessionStatus.Failed,
  ESessionStatus.StartFailed,
  ESessionStatus.SetupFailed,
])

export const isFailedFactoryRun = (run: {
  outcome: string
  state: ESessionStatus | null
}): boolean => run.outcome === 'failed' || (run.state !== null && FAILED_STATES.has(run.state))
