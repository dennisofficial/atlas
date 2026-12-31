import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import {
  createTranscriptFold,
  openTaskCallIdsOf,
  type RevealGate,
} from '@dltech/atlas-client/transcript'
import { useMemo, useState } from 'react'

import type { SessionNameOf } from '@/features/threads/data/transcript-items'
import {
  sessionDurableOf,
  sessionTranscriptWith,
  type SessionTranscript,
} from './session-transcript'

export const useSessionTranscript = ({
  snapshot,
  reveal,
  sessionNameOf,
}: {
  snapshot: Pick<
    SessionSnapshot,
    'events' | 'foldable' | 'pending' | 'overlay' | 'toolOutputs' | 'status' | 'view'
  >
  reveal?: RevealGate | null | undefined
  sessionNameOf?: SessionNameOf | undefined
}): SessionTranscript => {
  const [fold] = useState(createTranscriptFold)
  const durable = useMemo(
    () =>
      sessionDurableOf({
        events: snapshot.events,
        foldable: snapshot.foldable,
        pending: snapshot.pending,
        fold,
      }),
    [snapshot.events, snapshot.foldable, snapshot.pending, fold],
  )
  const openTaskCallIds = useMemo(
    () => openTaskCallIdsOf(snapshot.view?.mcpTasks ?? []),
    [snapshot.view?.mcpTasks],
  )
  return useMemo(
    () =>
      sessionTranscriptWith({
        durable,
        openTaskCallIds,
        overlay: snapshot.overlay,
        toolOutputs: snapshot.toolOutputs,
        status: snapshot.status,
        ...(reveal === undefined ? {} : { reveal }),
        sessionNameOf,
      }),
    [
      durable,
      openTaskCallIds,
      snapshot.overlay,
      snapshot.toolOutputs,
      snapshot.status,
      reveal,
      sessionNameOf,
    ],
  )
}
