import { SandboxUnavailableError } from '@dltech/atlas-host'

export enum EWakeFailure {
  Deadline = 'deadline',
  Error = 'error',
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
}

export class WakeFailedError extends SandboxUnavailableError {
  readonly report: WakeFailureReport

  constructor(args: { message: string; report: WakeFailureReport }) {
    super(args.message)
    this.report = args.report
  }
}
