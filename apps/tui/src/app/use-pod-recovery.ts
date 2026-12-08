import type { TranscriptEntry } from '@dltech/atlas-client/transcript'
import type { SessionStatusOutput } from '@dltech/atlas-protocol'

import { podStartSignalOf } from '../ui/pod-start-signal'
import type { SessionApi } from './session-api'
import { type ReplacePodControl, useReplacePod } from './use-replace-pod'
import { useSessionWake } from './use-session-wake'

export function usePodRecovery(args: {
  api: SessionApi
  sessionId: string
  live: boolean
  status: SessionStatusOutput | undefined
  entries: readonly TranscriptEntry[]
  now: number
  onProblem: (reason: string) => void
}): {
  wake: ReturnType<typeof useSessionWake>
  replace: ReplacePodControl
  replaceOffered: boolean
} {
  const wake = useSessionWake({ api: args.api, sessionId: args.sessionId, live: args.live })
  const replace = useReplacePod({
    api: args.api,
    sessionId: args.sessionId,
    onProblem: args.onProblem,
  })
  const replaceOffered = podStartSignalOf({
    status: args.status,
    entries: args.entries,
    now: args.now,
    retryHint: '',
  }).replacePod
  return { wake, replace, replaceOffered }
}
