import {
  preparedBeforeOfState,
  preparedInstanceOfState,
  setupInFlightOfState,
  type ThreadId,
} from '@dltech/atlas-core'
import { logFieldsOf } from '@dltech/atlas-observability'

import type { HeldSessionDeps } from './held-session-deps'
import type { PrepareResult } from './ports'
import { recordPrepare } from './prepare-record'
import type { SessionRecord } from './record/record-adapter'

export class PreparedInstance {
  constructor(
    private readonly args: {
      deps: HeldSessionDeps
      abandoned(): boolean
    },
  ) {}

  follow(args: {
    record: SessionRecord
    threadId: ThreadId
    attempt: Promise<PrepareResult>
  }): void {
    void args.attempt
      .then((result) => this.record({ ...args, result }))
      .catch((error: unknown) =>
        this.args.deps.log?.error({
          source: 'holder.prepare',
          message: `recording the sandbox instance of ${this.args.deps.sessionId} failed`,
          ...logFieldsOf({ error }),
        }),
      )
  }

  private async record(args: {
    record: SessionRecord
    threadId: ThreadId
    result: PrepareResult
  }): Promise<void> {
    const { result } = args
    if (this.args.abandoned() || !result.ok || result.instanceId === undefined) return
    const state = args.record.eventCache().hostState()
    if (!preparedBeforeOfState(state) || setupInFlightOfState(state)) return
    const recorded = preparedInstanceOfState(state)
    const sameInstance =
      recorded === result.instanceId || (result.reused === true && recorded !== undefined)
    if (sameInstance && (result.notices ?? []).length === 0) return
    await recordPrepare({
      record: args.record,
      threadId: args.threadId,
      runId: this.args.deps.ids.nextRunId(),
      inboxHead: 0,
      result: { ...result, reused: sameInstance },
      attempt: undefined,
      resuming: false,
      started: [],
      lostSetup: [],
    })
  }
}
