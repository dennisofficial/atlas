import type { RunId, ThreadId } from '@dltech/atlas-core'

import { TurnLedgerPort, type ThreadTreeSpend, type TurnSpend } from '@dltech/atlas-agent'

export class SpendLedger extends TurnLedgerPort {
  private readonly byRun = new Map<RunId, TurnSpend>()

  record(spend: TurnSpend): Promise<void> {
    this.byRun.set(spend.runId, spend)
    return Promise.resolve()
  }

  forThread(args: { threadId: ThreadId }): Promise<TurnSpend[]> {
    const rows = [...this.byRun.values()].filter((row) => row.threadId === args.threadId)
    return Promise.resolve(rows)
  }

  forThreadTree(args: { threadId: ThreadId }): Promise<ThreadTreeSpend> {
    return this.forThread(args).then((own) => ({ own, delegated: [] }))
  }

  lastForRun(runId: RunId): TurnSpend | undefined {
    return this.byRun.get(runId)
  }
}
