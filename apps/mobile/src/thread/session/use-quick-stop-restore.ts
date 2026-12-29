import { quickStopRestoresToApply } from '@dltech/atlas-client/session'
import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import type { Attachment } from '@dltech/atlas-core'
import { useEffect } from 'react'

import { stagedStore } from './staged-store'

export const useQuickStopRestore = ({
  sessionId,
  quickStops,
  restore,
}: {
  sessionId: string
  quickStops: SessionSnapshot['quickStops']
  restore: (draft: { text: string; attachments: readonly Attachment[] }) => void
}) => {
  useEffect(() => {
    const pending = quickStopRestoresToApply({
      quickStops,
      clientIds: stagedStore.sentClientIdsOf(sessionId),
      handled: stagedStore.handledQuickStopsOf(sessionId),
    })
    if (pending.length === 0) return
    stagedStore.rememberHandledQuickStops({
      sessionId,
      rewindEventIds: pending.map((entry) => entry.rewindEventId),
    })
    restore({
      text: pending.map((entry) => entry.text).join('\n\n'),
      attachments: pending.flatMap((entry) => [...entry.attachments]),
    })
  }, [quickStops, sessionId, restore])
}
