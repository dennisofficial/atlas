import { ECallError, stepCalls } from '@dltech/atlas-core'

import { EDaemonErrorKind } from '../frames'
import { ECallJournalState } from './call-store'
import type { CallAges } from './evictions'
import { readJournal } from './live-call'
import type { LiveCallPort } from './live-calls'
import { type LedgerOutcome, refused, staleEpoch, unknownKey } from './outcomes'

export const ackCall = async (
  port: LiveCallPort,
  args: { key: string; epoch: number; ages: CallAges },
): Promise<LedgerOutcome> => {
  const stepped = stepCalls({
    state: port.window(args.key),
    input: { type: 'ack', key: args.key, resultRecorded: true, epoch: args.epoch },
  })
  if (stepped.effects.errors.includes(ECallError.StaleEpoch)) return staleEpoch(args.epoch)
  const call = port.calls.get(args.key)
  if (call === undefined) {
    const stored = await readJournal({
      store: port.store,
      key: args.key,
      onFault: port.onFault,
    }).catch(() => undefined)
    if (stored?.state !== ECallJournalState.Done) return unknownKey(args.key)
    if (args.epoch < port.epoch() || args.epoch < stored.epoch) return staleEpoch(args.epoch)
    await port.discard(args.key)
    return { ok: true }
  }
  if (!stepped.effects.deleted.includes(args.key)) {
    return refused({
      errorKind: EDaemonErrorKind.NotDone,
      message: `${args.key} is still running`,
    })
  }
  port.commit(stepped, args.key)
  args.ages.forget(args.key)
  port.calls.delete(args.key)
  port.arrivals.forget(args.key)
  await call.output.drain()
  await port.discard(args.key)
  return { ok: true }
}
