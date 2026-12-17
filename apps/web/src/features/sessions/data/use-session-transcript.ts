import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import { createTranscriptFold, type RevealGate } from '@dltech/atlas-client/transcript'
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
  snapshot: Pick<SessionSnapshot, 'events' | 'foldable' | 'overlay' | 'toolOutputs' | 'status'>
  reveal?: RevealGate | null | undefined
  sessionNameOf?: SessionNameOf | undefined
}): SessionTranscript => {
  const [fold] = useState(createTranscriptFold)
  const durable = useMemo(
    () => sessionDurableOf({ events: snapshot.events, foldable: snapshot.foldable, fold }),
    [snapshot.events, snapshot.foldable, fold],
  )
  return useMemo(
    () =>
      sessionTranscriptWith({
        durable,
        overlay: snapshot.overlay,
        toolOutputs: snapshot.toolOutputs,
        status: snapshot.status,
        ...(reveal === undefined ? {} : { reveal }),
        sessionNameOf,
      }),
    [durable, snapshot.overlay, snapshot.toolOutputs, snapshot.status, reveal, sessionNameOf],
  )
}
