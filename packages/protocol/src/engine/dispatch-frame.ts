import type { DaemonFrame, HostFrame } from '../frames'
import type { CallLedger, LedgerOutcome } from './ledger'
import type { Peer } from './peer-frames'

export type DispatchFrame = Exclude<
  HostFrame,
  { kind: 'hello' } | { kind: 'ping' } | { kind: 'answer' } | { kind: 'cancel-scope' }
>

export const dispatchFrame = (args: {
  ledger: CallLedger
  peer: Peer
  frame: DispatchFrame
  send(frame: DaemonFrame): void
}): Promise<LedgerOutcome> => {
  const { ledger, peer, frame, send } = args
  if (frame.kind === 'ack') return ledger.ack({ key: frame.key, epoch: frame.epoch })
  if (frame.kind === 'cancel')
    return Promise.resolve(ledger.cancel({ key: frame.key, epoch: frame.epoch }))
  return ledger.run({
    key: frame.key,
    epoch: frame.epoch,
    op: frame.op,
    owner: peer,
    fromOffset: frame.fromOffset ?? 0,
    onReply: (state) => send({ kind: 'run-reply', key: frame.key, state }),
    sink: {
      output: ({ offset, bytes }) =>
        send({
          kind: 'output',
          key: frame.key,
          offset,
          bytes: Buffer.from(bytes).toString('base64'),
        }),
      result: ({ result }) => send({ kind: 'result', key: frame.key, result }),
    },
  })
}
