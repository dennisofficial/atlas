import { messageOf } from '@dltech/atlas-core'

import type { PrepareResult } from '../holder/ports'
import { sandboxWakeFailureOf } from './errors'
import { WorkspaceGate, type WorkspaceGateOutcome } from './workspace-gate'

export type WorkspaceWait = {
  wait(signal?: AbortSignal | undefined): Promise<WorkspaceGateOutcome>
}

type FilesReached = { promise: Promise<void>; resolve(): void }

const reachedOf = (): FilesReached => Promise.withResolvers<void>()

const reachedAlready = (): FilesReached => {
  const reached = reachedOf()
  reached.resolve()
  return reached
}

const PREPARED: PrepareResult = { ok: true }

const failedOf = (error: unknown): PrepareResult => {
  const wakeFailure = sandboxWakeFailureOf(error)
  return {
    ok: false,
    reason: messageOf(error),
    ...(wakeFailure === undefined ? {} : { wakeFailure }),
  }
}

export class FilesReadyGate implements WorkspaceWait {
  private readonly ready = new WorkspaceGate()
  private filesReached: FilesReached = reachedAlready()

  arm(attempt: Promise<PrepareResult>): void {
    this.filesReached = reachedOf()
    this.ready.arm(this.untilFilesReached(attempt))
  }

  markFilesReady(): void {
    this.filesReached.resolve()
  }

  wait(signal?: AbortSignal | undefined): Promise<WorkspaceGateOutcome> {
    return this.ready.wait(signal)
  }

  private untilFilesReached(attempt: Promise<PrepareResult>): Promise<PrepareResult> {
    return Promise.race([attempt.catch(failedOf), this.filesReached.promise.then(() => PREPARED)])
  }
}
