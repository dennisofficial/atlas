import { EStreamConnectionState } from './connection-machine'
import type { StreamNetworkSignal } from './stream-ports'

export const createConnectionNetwork = (args: {
  signal: StreamNetworkSignal
  onOnline(): void
}): ((phase: EStreamConnectionState) => void) => {
  let unsubscribe: (() => void) | undefined
  return (phase) => {
    if (phase === EStreamConnectionState.Closed) {
      unsubscribe?.()
      unsubscribe = undefined
      return
    }
    unsubscribe ??= args.signal(args.onOnline)
  }
}
