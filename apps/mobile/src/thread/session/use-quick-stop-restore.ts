import { quickStopRestoresToApply } from '@dltech/atlas-client/session'
import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import type { Attachment } from '@dltech/atlas-core'
import { type MutableRefObject, useEffect } from 'react'

import { handledQuickStopsOf, rememberHandledQuickStops } from './handled-quick-stops'

export const useQuickStopRestore = ({
  sessionId,
  quickStops,
  sent,
  restore,
}: {
  sessionId: string
  quickStops: SessionSnapshot['quickStops']
  sent: MutableRefObject<ReadonlySet<string>>
  restore: (draft: { text: string; attachments: readonly Attachment[] }) => void
}) => {
  useEffect(() => {
    const pending = quickStopRestoresToApply({
      quickStops,
      clientIds: [...sent.current],
      handled: handledQuickStopsOf(sessionId),
    })
    if (pending.length === 0) return
    rememberHandledQuickStops({
      sessionId,
      rewindEventIds: pending.map((entry) => entry.rewindEventId),
    })
    restore({
      text: pending.map((entry) => entry.text).join('\n\n'),
      attachments: pending.flatMap((entry) => [...entry.attachments]),
    })
  }, [quickStops, sessionId, sent, restore])
}
