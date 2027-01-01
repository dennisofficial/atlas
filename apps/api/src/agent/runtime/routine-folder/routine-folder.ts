import { CallInterruptedError, messageOf } from '@dltech/atlas-core'
import type { BootNotice } from '@dltech/atlas-host'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'
import type { FolderSyncResult } from '@dltech/atlas-protocol'

import { routineFolderNoticesOf } from './notices'

const PULL_WAIT_MS = 20_000
const SAVE_WAIT_MS = 15_000
const FRESH_MS = 10_000

export type FolderCall = { pull: boolean; waitMs: number }

type FolderArgs = {
  routineId: string
  ask: (call: FolderCall) => Promise<FolderSyncResult>
  now: () => number
  log?: LogPort | undefined
}

const unanswered = (error: unknown): FolderSyncResult => ({
  pulled: false,
  failure: messageOf(error),
  conflicts: [],
  unsaved: [],
  notes: null,
})

export class RoutineFolder {
  private pulling: Promise<readonly BootNotice[]> | undefined
  private pulled: { at: number; notices: readonly BootNotice[] } | undefined

  constructor(private readonly args: FolderArgs) {}

  pull(): Promise<readonly BootNotice[]> {
    this.pulling ??= this.pullNow().finally(() => {
      this.pulling = undefined
    })
    return this.pulling
  }

  async pullForTurn(): Promise<readonly BootNotice[]> {
    const { pulled } = this
    const justPulled = pulled !== undefined && this.args.now() - pulled.at < FRESH_MS
    return justPulled ? pulled.notices : await this.pull()
  }

  async save(): Promise<void> {
    await this.sync({ pull: false, waitMs: SAVE_WAIT_MS })
    this.pulled = undefined
  }

  private async pullNow(): Promise<readonly BootNotice[]> {
    const answer = await this.sync({ pull: true, waitMs: PULL_WAIT_MS })
    const notices = routineFolderNoticesOf(answer)
    this.pulled = { at: this.args.now(), notices }
    return notices
  }

  private async sync(call: FolderCall): Promise<FolderSyncResult> {
    const answer = await this.answerOf(call).catch(unanswered)
    if (answer.failure !== null) this.report({ call, error: new Error(answer.failure) })
    return answer
  }

  private async answerOf(call: FolderCall): Promise<FolderSyncResult> {
    try {
      return await this.args.ask(call)
    } catch (error) {
      if (!(error instanceof CallInterruptedError)) throw error
      return await this.args.ask(call)
    }
  }

  private report(args: { call: FolderCall; error: Error }): void {
    this.args.log?.error({
      source: 'runtime.routine-folder',
      message: `${args.call.pull ? 'pulling' : 'saving'} the folder of routine ${this.args.routineId} failed`,
      ...logFieldsOf({ error: args.error }),
    })
  }
}
