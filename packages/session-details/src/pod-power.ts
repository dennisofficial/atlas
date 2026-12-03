import { EPodPowerPhase } from '@dltech/atlas-core'

export const POD_TURN_RUNNING = 'TURN_RUNNING'
export const POD_SLEEP_DEADLINE_MS = 30_000
export const POD_SLEEP_FAILURE = 'The pod did not confirm the stop. Try again.'

export type PodPowerState =
  | { phase: 'awake' }
  | { phase: 'confirm' }
  | { phase: 'sleeping' }
  | { phase: 'waking'; from: EPodPowerPhase | undefined }

export type PodPowerEvent =
  | { type: 'sleep' }
  | { type: 'sleeping' }
  | { type: 'turn-running' }
  | { type: 'wake'; from: EPodPowerPhase | undefined }
  | { type: 'cancel' }

export type PodDeclaredState = 'running' | 'sleeping' | undefined

export const nextPodPower = (args: {
  state: PodPowerState
  event: PodPowerEvent
}): PodPowerState => {
  if (args.event.type === 'cancel') return { phase: 'awake' }
  if (args.event.type === 'turn-running') return { phase: 'confirm' }
  if (args.event.type === 'wake') return { phase: 'waking', from: args.event.from }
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
  if (state.phase === 'waking' && power !== state.from) return { phase: 'awake' }
  return state
}

export type PodPowerDeadline = { afterMs: number; failure: string }

export const podPowerDeadlineOf = (args: {
  phase: PodPowerState['phase']
  sleepDeadlineMs: number
}): PodPowerDeadline | undefined => {
  if (args.phase === 'sleeping')
    return { afterMs: args.sleepDeadlineMs, failure: POD_SLEEP_FAILURE }
  return undefined
}
