import type { ESandboxWakeFailure } from '../record/sandbox-wake'

export const SANDBOX_UNREACHABLE_GUIDANCE =
  "The sandbox did not answer, so more tool calls this turn will not help. Stop making sandbox tool calls, tell the operator what failed, and end your turn. The operator's next message wakes the sandbox again."

/** Why a wake failed, in the terms the transcript row and the pod panel both read. */
export type SandboxWakeFailure = {
  failure: ESandboxWakeFailure
  sandboxReason?: string | undefined
}

export class SandboxUnavailableError extends Error {
  wakeFailure?: SandboxWakeFailure | undefined

  constructor(reason: string) {
    super(`${reason}. Nothing ran. ${SANDBOX_UNREACHABLE_GUIDANCE}`)
    this.name = 'SandboxUnavailableError'
  }
}

export const sandboxWakeFailureOf = (error: unknown): SandboxWakeFailure | undefined =>
  error instanceof SandboxUnavailableError ? error.wakeFailure : undefined
