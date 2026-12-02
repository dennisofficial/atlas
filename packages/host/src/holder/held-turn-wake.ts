import { EWakeWait, type WakeWaitResult } from './held-wake'
import { awaitWakeWithSpan } from './wake-wait-span'

const WAKE_FAILED_REASON = 'the sandbox wake failed'

type WakeArgs = Parameters<typeof awaitWakeWithSpan>[0]

export type SettledWake = Exclude<WakeWaitResult, { state: EWakeWait.Ready }>

export type TurnWake = {
  inFlight: boolean
  settled: Promise<WakeWaitResult>
}

export const startTurnWake = (args: {
  wake: WakeArgs
  abortTurn(reason: string): void
}): TurnWake => {
  const inFlight = args.wake.gate?.settled === 'pending'
  const settled = awaitWakeWithSpan(args.wake)
  void settled.then(
    (woke) => {
      if (woke.state !== EWakeWait.Failed) return
      if (args.wake.signal.aborted) return
      args.abortTurn(WAKE_FAILED_REASON)
    },
    () => undefined,
  )
  return { inFlight, settled }
}
