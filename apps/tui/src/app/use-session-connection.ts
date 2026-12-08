import { useMemo } from 'react'

import { connectionViewOf } from './connection-view'
import { pendingOperatorRequestOf } from './operator-request'
import type { useSessionTranscript } from './use-session-transcript'

export function useSessionConnection(transcript: ReturnType<typeof useSessionTranscript>) {
  const request = useMemo(
    () => pendingOperatorRequestOf({ events: transcript.foldable }),
    [transcript.foldable],
  )
  const connection = useMemo(
    () => connectionViewOf({ connection: transcript.connection, status: transcript.status }),
    [transcript.connection, transcript.status],
  )
  return { request, connection }
}
