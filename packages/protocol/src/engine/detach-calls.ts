import type { CallLedger } from './ledger'
import { ECallWork, ExecutingCalls } from './live-call'

const DISPATCH_GRACE_MS = 30_000
const DEFINITE_END_MS = 5_000
const ABORT_SETTLE_MS = 1_000

const endUndispatched = async (ledger: CallLedger): Promise<void> => {
  const ending = new ExecutingCalls()
  ending.track(ledger.halt(), { work: ECallWork.Dispatch })
  await ending.settled(DEFINITE_END_MS)
}

export const detachCalls = async (args: {
  graceMs: number
  dispatchMs?: number | undefined
  executing: ExecutingCalls
  ledger: CallLedger
}): Promise<void> => {
  const { executing, ledger } = args
  await executing.settled(args.dispatchMs ?? DISPATCH_GRACE_MS, { work: ECallWork.Dispatch })
  await endUndispatched(ledger)
  if (await executing.settled(args.graceMs, { work: ECallWork.Fixed })) return
  ledger.interruptFixed()
  await executing.settled(ABORT_SETTLE_MS, { work: ECallWork.Fixed })
}
