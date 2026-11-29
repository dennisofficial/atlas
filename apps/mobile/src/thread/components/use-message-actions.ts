import * as Clipboard from 'expo-clipboard'
import { useCallback, useEffect, useMemo, useState } from 'react'

import {
  EMessageAction,
  messageActionsOf,
  type MessageActionHandlers,
  type QueuedMessageActions,
} from '../message-actions'
import type { MessageRow } from '../rows'

const COPIED_MS = 2_000

export const useMessageActions = (args: {
  row: MessageRow
  queued: boolean
  handlers: MessageActionHandlers | undefined
  queuedActions: QueuedMessageActions | undefined
}): {
  actions: readonly EMessageAction[]
  copied: boolean
  handleAction: (action: EMessageAction) => void
} => {
  const { row, queued, handlers, queuedActions } = args
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return undefined
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])
  const actions = useMemo(
    () =>
      messageActionsOf({
        row,
        queued,
        withdrawable: queuedActions !== undefined,
        rewindPoints: handlers?.rewindPoints,
        summarisePoints: handlers?.summarisePoints,
      }),
    [row, queued, handlers, queuedActions],
  )
  const handleAction = useCallback(
    (action: EMessageAction) => {
      if (action === EMessageAction.Copy) {
        void Clipboard.setStringAsync(row.text)
          .then(() => setCopied(true))
          .catch(() => undefined)
        return
      }
      if (action === EMessageAction.Edit) {
        queuedActions?.onEdit()
        return
      }
      if (action === EMessageAction.Remove) {
        queuedActions?.onRemove()
        return
      }
      if (action === EMessageAction.Rewind) {
        handlers?.onRewind(row)
        return
      }
      handlers?.onSummarise(row)
    },
    [row, handlers, queuedActions],
  )
  return { actions, copied, handleAction }
}
