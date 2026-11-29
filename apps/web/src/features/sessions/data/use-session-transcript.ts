import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import type { RevealGate } from '@dltech/atlas-client/transcript'
import { useMemo } from 'react'

import type { SessionNameOf, ThreadTranscriptView } from '@/features/threads/data/transcript-items'
import { sessionDurableOf, sessionTranscriptWith } from './session-transcript'

export const useSessionTranscript = ({
  snapshot,
  reveal,
  sessionNameOf,
}: {
  snapshot: Pick<SessionSnapshot, 'events' | 'foldable' | 'overlay'>
  reveal?: RevealGate | null | undefined
  sessionNameOf?: SessionNameOf | undefined
}): ThreadTranscriptView => {
  const durable = useMemo(() => sessionDurableOf(snapshot.events), [snapshot.events])
  return useMemo(
    () =>
      sessionTranscriptWith({
        durable,
        foldable: snapshot.foldable,
        overlay: snapshot.overlay,
        ...(reveal === undefined ? {} : { reveal }),
        sessionNameOf,
      }),
    [durable, snapshot.foldable, snapshot.overlay, reveal, sessionNameOf],
  )
}
