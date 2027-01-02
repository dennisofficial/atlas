import type { CallLedger } from './ledger'
import type { ExecutingCalls } from './live-call'

const ABORT_SETTLE_MS = 1_000

export const detachCalls = async (args: {
  graceMs: number
  executing: ExecutingCalls
  ledger: CallLedger
}): Promise<void> => {
  if (await args.executing.settled(args.graceMs, { fixed: true })) return
  args.ledger.interruptFixed()
  await args.executing.settled(ABORT_SETTLE_MS, { fixed: true })
}
