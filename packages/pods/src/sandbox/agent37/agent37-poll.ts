import { setTimeout as pause } from 'node:timers/promises'

export type Agent37PollSignal = AbortSignal | undefined

export const pollPause = (args: { ms: number; signal?: Agent37PollSignal }): Promise<void> =>
  pause(args.ms, undefined, args.signal === undefined ? {} : { signal: args.signal })

export const AGENT37_POLL_MS = 500

export const AGENT37_REISSUE_POLLS = 20

export const AGENT37_NO_DEADLINE_MS = Number.POSITIVE_INFINITY

export const agent37StatusLogOf = (args: {
  instanceId: string
  log?: ((line: string) => void) | undefined
}): ((status: string) => void) => {
  let last: string | undefined
  return (status) => {
    if (status === last) return
    last = status
    args.log?.(`agent37 instance ${args.instanceId} is ${status}`)
  }
}
