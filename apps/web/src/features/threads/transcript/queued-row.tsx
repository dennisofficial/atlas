'use client'

import type { QueuedTurn } from '@/features/sessions/data/queued-transcript'

import { TurnView, type QueuedTurnActions, type TranscriptActions } from './transcript-turn'

const DIM = 'opacity-45 transition-opacity hover:opacity-100 focus-within:opacity-100'

export function QueuedRowItem({
  row,
  now,
  userName,
  actions,
  waitLabel,
  onEdit,
  onRemove,
  onRetry,
}: {
  row: QueuedTurn
  now: number
  userName: string | undefined
  actions: TranscriptActions
  waitLabel?: string | undefined
  onEdit: (inboxId: string) => void
  onRemove: (inboxId: string) => void
  onRetry?: ((clientId: string) => void) | undefined
}) {
  const { withdraw, retryClientId } = row
  const queued: QueuedTurnActions | undefined =
    withdraw === undefined
      ? undefined
      : {
          label: row.label ?? waitLabel ?? 'Queued',
          disabled: withdraw.disabled,
          onEdit: () => onEdit(withdraw.inboxId),
          onRemove: () => onRemove(withdraw.inboxId),
          ...(retryClientId === undefined || onRetry === undefined
            ? {}
            : { onRetry: () => onRetry(retryClientId) }),
        }
  return (
    <section aria-label="Queued" data-queued={row.turn.kind} className={DIM}>
      <TurnView turn={row.turn} now={now} userName={userName} actions={actions} queued={queued} />
    </section>
  )
}
