import type { CallOp, CallResult } from '@dltech/atlas-protocol'

import { newKey, type RemoteCalls } from '../calls/remote-calls'

export const checkpointCallOf = async (args: {
  remoteCalls: Pick<RemoteCalls, 'invoke' | 'ack'>
  op: CallOp
}): Promise<CallResult | undefined> => {
  const key = newKey()
  try {
    return await args.remoteCalls.invoke({ key, op: args.op })
  } catch {
    return undefined
  } finally {
    void args.remoteCalls.ack({ key }).catch(() => undefined)
  }
}
