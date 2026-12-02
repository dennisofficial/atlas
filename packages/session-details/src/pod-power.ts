import { EPodPowerPhase } from '@dltech/atlas-core'

export const POD_TURN_RUNNING = 'TURN_RUNNING'
export const POD_WAKE_DEADLINE_MS = 60_000
export const POD_WAKE_FAILURE = 'The pod did not report running. Try again.'
export const POD_SLEEP_DEADLINE_MS = 30_000
export const POD_SLEEP_FAILURE = 'The pod did not confirm the stop. Try again.'

export type PodPowerState =
  | { phase: 'awake' }
  | { phase: 'confirm' }
  | { phase: 'sleeping' }
  | { phase: 'waking' }

export type PodPowerEvent =
  | { type: 'sleep' }
  | { type: 'sleeping' }
  | { type: 'turn-running' }
  | { type: 'wake' }
  | { type: 'cancel' }

export type PodDeclaredState = 'running' | 'sleeping' | undefined

export const nextPodPower = (args: {
  state: PodPowerState
  event: PodPowerEvent
}): PodPowerState => {
  if (args.event.type === 'cancel') return { phase: 'awake' }
  if (args.event.type === 'turn-running') return { phase: 'confirm' }
  if (args.event.type === 'wake') return { phase: 'waking' }
  return { phase: 'sleeping' }
}

const stopHeldByServer = (power: EPodPowerPhase | undefined): boolean =>
  power === EPodPowerPhase.Stopping ||
  power === EPodPowerPhase.Asleep ||
  power === EPodPowerPhase.Failed

export const podPowerSettled = (args: {
  state: PodPowerState
  declared: PodDeclaredState
  power?: EPodPowerPhase | undefined
}): PodPowerState => {
  const { state, declared, power } = args
  if (state.phase === 'sleeping' && (declared === 'sleeping' || stopHeldByServer(power))) {
    return { phase: 'awake' }
  }
  if (
    state.phase === 'waking' &&
    (declared === 'running' || power === EPodPowerPhase.Starting || power === EPodPowerPhase.Failed)
  ) {
    return { phase: 'awake' }
  }
  return state
}

export type PodPowerDeadline = { afterMs: number; failure: string }

export const podPowerDeadlineOf = (args: {
  phase: PodPowerState['phase']
  wakeDeadlineMs: number
  sleepDeadlineMs: number
}): PodPowerDeadline | undefined => {
  if (args.phase === 'waking') return { afterMs: args.wakeDeadlineMs, failure: POD_WAKE_FAILURE }
  if (args.phase === 'sleeping')
    return { afterMs: args.sleepDeadlineMs, failure: POD_SLEEP_FAILURE }
  return undefined
}
