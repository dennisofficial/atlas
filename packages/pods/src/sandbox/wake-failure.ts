import { ESandboxWakeFailure } from '@dltech/atlas-core'
import { SandboxUnavailableError } from '@dltech/atlas-host'

export enum EWakeFailure {
  Deadline = 'deadline',
  Error = 'error',
  Provider = 'provider',
}

const SANDBOX_WAKE_FAILURE_OF: Readonly<Record<EWakeFailure, ESandboxWakeFailure>> = {
  [EWakeFailure.Deadline]: ESandboxWakeFailure.Deadline,
  [EWakeFailure.Error]: ESandboxWakeFailure.Error,
  [EWakeFailure.Provider]: ESandboxWakeFailure.Provider,
}

export enum EWakeStage {
  Resolve = 'resolve',
  Instance = 'instance',
  Daemon = 'daemon',
  Endpoint = 'endpoint',
}

export type WakeFailureReport = {
  reason: EWakeFailure
  stage: EWakeStage
  instanceId: string | undefined
  elapsedMs: number
  retries: number
  lastStatus: number | undefined
  lastCode: string | undefined
  error: string
  sandboxReason?: string | undefined
  sandboxStatus?: string | undefined
  readStartedAt?: string | undefined
}

export class WakeFailedError extends SandboxUnavailableError {
  readonly report: WakeFailureReport

  constructor(args: { message: string; report: WakeFailureReport }) {
    super(args.message)
    this.report = args.report
    this.wakeFailure = {
      failure: SANDBOX_WAKE_FAILURE_OF[args.report.reason],
      ...(args.report.sandboxReason === undefined
        ? {}
        : { sandboxReason: args.report.sandboxReason }),
    }
  }
}
