import { space } from '@dltech/atlas-ui/tokens'
import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'

import type { QueuedMessageActions } from '../message-actions'
import type { SessionNameOf, ThreadRow } from '../rows'
import {
  queuedLabelOf,
  QUEUED_ROW_OPACITY,
  type QueuedTranscript,
} from '../session/queued-transcript'
import { ThreadRowView } from './thread-row'

export type QueuedTurnsProps = {
  queued: QueuedTranscript
  onEdit?: ((inboxId: number) => void) | undefined
  onRemove?: ((inboxId: number) => void) | undefined
}

type QueuedTurnProps = {
  row: ThreadRow
  label: string
  withdrawInboxId: number | undefined
  threadId: string | undefined
  sessionId: string | undefined
  sessionNameOf?: SessionNameOf | undefined
  onEdit?: ((inboxId: number) => void) | undefined
  onRemove?: ((inboxId: number) => void) | undefined
}

const QueuedTurn = ({
  row,
  label,
  withdrawInboxId,
  threadId,
  sessionId,
  sessionNameOf,
  onEdit,
  onRemove,
}: QueuedTurnProps) => {
  const queuedActions = useMemo((): QueuedMessageActions | undefined => {
    if (withdrawInboxId === undefined || onEdit === undefined || onRemove === undefined) {
      return undefined
    }
    return {
      onEdit: () => onEdit(withdrawInboxId),
      onRemove: () => onRemove(withdrawInboxId),
    }
  }, [withdrawInboxId, onEdit, onRemove])
  return (
    <View style={styles.row}>
      <ThreadRowView
        row={row}
        threadId={threadId}
        sessionId={sessionId}
        sessionNameOf={sessionNameOf}
        queuedLabel={label}
        queuedActions={queuedActions}
      />
    </View>
  )
}

export const QueuedTurns = ({
  queued,
  threadId,
  sessionId,
  sessionNameOf,
  onEdit,
  onRemove,
}: QueuedTurnsProps & {
  threadId: string | undefined
  sessionId: string | undefined
  sessionNameOf?: SessionNameOf | undefined
}) => {
  if (queued.rows.length === 0) return null
  const label = queuedLabelOf(queued)
  return (
    <View accessibilityLabel="Queued">
      {queued.rows.map(({ id, row, withdrawInboxId }) => (
        <QueuedTurn
          key={id}
          row={row}
          label={label}
          withdrawInboxId={withdrawInboxId}
          threadId={threadId}
          sessionId={sessionId}
          sessionNameOf={sessionNameOf}
          onEdit={onEdit}
          onRemove={onRemove}
        />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    opacity: QUEUED_ROW_OPACITY,
    paddingVertical: space(1.5),
  },
})
