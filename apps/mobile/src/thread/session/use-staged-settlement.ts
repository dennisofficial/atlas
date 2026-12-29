import type { RecordEvent } from '@dltech/atlas-core'
import { useEffect } from 'react'

import { settlementOf, type StagedRestore, type StagedSend } from './staged-send'

export const useStagedSettlement = (args: {
  staged: readonly StagedSend[]
  events: readonly RecordEvent[]
  unread: ReadonlySet<string>
  ownedInboxIds: ReadonlySet<number>
  onSettled: (clientIds: ReadonlySet<string>) => void
  onRestore: (restored: StagedRestore) => void
  onNotice: (text: string) => void
}): void => {
  const { staged, events, unread, ownedInboxIds, onSettled, onRestore, onNotice } = args
  useEffect(() => {
    if (staged.length === 0) return
    const settlement = settlementOf({ staged, events, unread, ownedInboxIds })
    if (
      settlement.kept.length === staged.length &&
      settlement.restored.length === 0 &&
      settlement.notices.length === 0
    ) {
      return
    }
    const kept = new Set(settlement.kept.map((entry) => entry.clientId))
    onSettled(
      new Set(staged.map((entry) => entry.clientId).filter((clientId) => !kept.has(clientId))),
    )
    if (settlement.restored.length > 0) {
      onRestore({
        text: settlement.restored.map((entry) => entry.text).join('\n\n'),
        attachments: settlement.restored.flatMap((entry) => [...entry.attachments]),
      })
    }
    if (settlement.notices.length > 0) onNotice(settlement.notices.join('\n'))
  }, [staged, events, unread, ownedInboxIds, onSettled, onRestore, onNotice])
}
