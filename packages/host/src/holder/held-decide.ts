import type { ThreadId } from '@dltech/atlas-core'

import type { Lapped } from './held-action-args'
import type { HeldSessionDeps } from './held-session-deps'
import { readHeldAction } from './held-snapshot'
import { ETakeoverLap } from './held-takeover'
import type { SessionRuntime } from './ports'
import type { SessionRecord } from './record/record-adapter'

export type HeldSnapshot = Awaited<ReturnType<typeof readHeldAction>>

export class HeldDecide {
  private probe: AbortController | undefined

  interrupt(): void {
    this.probe?.abort()
  }

  async read(args: {
    deps: HeldSessionDeps
    threadId: ThreadId
    draining: boolean
    turnRunning: boolean
    resumeAfterSeq: number
    runtime: SessionRuntime | undefined
    record: SessionRecord | undefined
    preparing: boolean
    setupRunning: boolean
    childrenRunning: number
    runningAgents: readonly string[]
    rotationPending: boolean
    summaryRunning: boolean
    shellsOwedSince: number | undefined
    holdUntil: string | null
    lap: Lapped
    archiveLatched: boolean
    request(): void
  }): Promise<HeldSnapshot | undefined> {
    const probe = new AbortController()
    this.probe = probe
    try {
      const snapshot = await args.lap({
        lap: ETakeoverLap.Decide,
        work: () =>
          readHeldAction({
            deps: args.deps,
            threadId: args.threadId,
            draining: args.draining,
            turnRunning: args.turnRunning,
            resumeAfterSeq: args.resumeAfterSeq,
            runtime: args.runtime,
            record: args.record,
            preparing: args.preparing,
            setupRunning: args.setupRunning,
            childrenRunning: args.childrenRunning,
            runningAgents: args.runningAgents,
            rotationPending: args.rotationPending,
            summaryRunning: args.summaryRunning,
            shellsOwedSince: args.shellsOwedSince,
            holdUntil: args.holdUntil,
            archiveLatched: args.archiveLatched,
            signal: probe.signal,
          }),
      })
      if (probe.signal.aborted) {
        args.request()
        return undefined
      }
      return snapshot
    } catch (error) {
      if (!probe.signal.aborted) throw error
      args.request()
      return undefined
    }
  }
}
