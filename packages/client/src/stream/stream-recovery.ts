import { EStreamErrorCode, type StreamServerMessage } from '@dltech/atlas-protocol'

import type { ConnectionInput } from './connection-machine'
import { ESessionConnection } from './follower-state'

const CATCH_UP_PROGRESS: ReadonlySet<StreamServerMessage['type']> = new Set([
  'events',
  'base',
  'view',
])

export const lifecycleInputOf = (frame: StreamServerMessage): ConnectionInput | undefined => {
  if (frame.type === 'ready') return { type: 'opened' }
  if (frame.type === 'going-away') {
    return { type: 'going-away', reconnectAfterMs: frame.reconnectAfterMs }
  }
  return undefined
}

export const renewsWatchdog = (args: {
  connection: ESessionConnection
  frame: StreamServerMessage
}): boolean =>
  args.connection !== ESessionConnection.CatchingUp || CATCH_UP_PROGRESS.has(args.frame.type)

export const recoversStream = (frame: StreamServerMessage): boolean =>
  frame.type === 'error' && frame.code === EStreamErrorCode.Internal
