import type { RemoteCalls } from '../../calls/remote-calls'
import { abortErrorOf } from './append-drafts'
import { LeaseLostError } from './lease-lost-error'

export const admitAppend = async (args: {
  remoteCalls: RemoteCalls
  fenced(): boolean
  signal: AbortSignal | undefined
}): Promise<void> => {
  await args.remoteCalls.awaitResize({ signal: args.signal })
  if (args.fenced()) {
    throw new LeaseLostError('the holder self-fenced; no append is attempted', 'self-fenced')
  }
  if (args.signal?.aborted === true) throw abortErrorOf(args.signal)
}
