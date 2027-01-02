import { ERunState, EDaemonErrorKind } from '../frames'
import type { CallRunArgs } from './live-calls'
import { expiredRecordResult } from './results'

export type RefusedOutcome = { ok: false; errorKind: EDaemonErrorKind; message: string }

export type LedgerOutcome = { ok: true } | RefusedOutcome

export const refused = (args: {
  errorKind: EDaemonErrorKind
  message: string
}): RefusedOutcome => ({
  ok: false,
  ...args,
})

export const staleEpoch = (epoch: number): RefusedOutcome =>
  refused({ errorKind: EDaemonErrorKind.StaleEpoch, message: `epoch ${epoch} is stale` })

export const unknownKey = (key: string): RefusedOutcome =>
  refused({ errorKind: EDaemonErrorKind.UnknownKey, message: `unknown key ${key}` })

export const restarting = (): RefusedOutcome =>
  refused({ errorKind: EDaemonErrorKind.Internal, message: 'the daemon is restarting' })

export const refuseExpired = (args: CallRunArgs): LedgerOutcome => {
  args.onReply(ERunState.Done)
  args.sink.result({ result: expiredRecordResult({ key: args.key, op: args.op.op }) })
  return { ok: true }
}
