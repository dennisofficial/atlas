import { quickStopRestoresToApply, type QuickStopEvidence } from '@dltech/atlas-client/session'
import type { Attachment } from '@dltech/atlas-core'
import { useEffect, type RefObject } from 'react'

import { handledQuickStopsOf, rememberHandledQuickStops } from './handled-quick-stops'

export const useQuickStopRestore = (args: {
  sessionId: string
  quickStops: readonly QuickStopEvidence[]
  sent: RefObject<ReadonlySet<string>>
  restore: (draft: { text: string; attachments: readonly Attachment[] }) => void
}): void => {
  const { sessionId, quickStops, sent, restore } = args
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
  }, [quickStops, sessionId, restore, sent])
}
