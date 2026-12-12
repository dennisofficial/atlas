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
  snapshot: Pick<SessionSnapshot, 'events' | 'foldable' | 'overlay'>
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
        events: snapshot.events,
        foldable: snapshot.foldable,
        overlay: snapshot.overlay,
        ...(reveal === undefined ? {} : { reveal }),
        sessionNameOf,
      }),
    [durable, snapshot.events, snapshot.foldable, snapshot.overlay, reveal, sessionNameOf],
  )
}
