import {
  podStartFactsOf,
  podStartHintOf,
  podStartHintShowsOf,
} from '@dltech/atlas-client/transcript'
import type { EPodPowerPhase, SandboxWake } from '@dltech/atlas-core'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'

export const POD_RESTART_BODY =
  'Running shells and services stop while the sandbox restarts. Files are kept and the agent keeps working.'

export const POD_STOP_TITLE = 'Stop the pod?'

export const POD_STOP_BODY =
  'The current turn stops. Services and shells pause and continue when the pod starts again. Preview links are down while it sleeps. Files are kept.'

export const BUSY_RESIZE_TITLE = 'Resize a pod that is working?'

export const podDiskRestartBody = (diskGb: number): string =>
  `The pod restarts with a ${diskGb} GB disk. Files are kept.`

export const busyResizeMessageOf = (args: {
  running: readonly string[]
  detail: string
}): string =>
  args.running.length === 0 ? args.detail : `${args.running.join(', ')} running. ${args.detail}`

export const resizeFailureTextOf = (error: string): string =>
  error === '' ? 'Could not resize the pod.' : `Could not resize the pod. ${error}`

export const powerFailureTextOf = (error: string): string => `Could not stop the pod. ${error}`

export const podStartClockTicksOf = (args: {
  powerPhase: EPodPowerPhase | undefined
  openWake: Pick<SandboxWake, 'startedAt'> | undefined
}): boolean => podStartHintShowsOf(args.powerPhase) && args.openWake !== undefined

export const podStartHintForOf = (args: {
  status: Pick<SessionStatusOutput, 'pod' | 'sandbox'> | undefined
  openWake: Pick<SandboxWake, 'startedAt'> | undefined
  now: number
}): string | undefined =>
  podStartHintOf({
    pod: podStartFactsOf(args.status),
    openWake: args.openWake,
    now: args.now,
  })
