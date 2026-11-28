'use client'

import type { SessionSnapshot } from '@dltech/atlas-client/stream'
import { Button } from '@dltech/atlas-ui/components/button'
import { Spinner } from '@dltech/atlas-ui/components/spinner'

import { canReconnectOf } from './data/session-state'
import { useSessionSyncStatus } from './data/use-session-sync-status'

export function ConnectionLine({
  snapshot,
  onReconnect,
}: {
  snapshot: Pick<SessionSnapshot, 'status' | 'connection' | 'error'>
  onReconnect: () => void
}) {
  const { line, catchingUp } = useSessionSyncStatus(snapshot)
  if (line === null) return null
  return (
    <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
      {catchingUp ? <Spinner /> : null}
      <p role="status" className="truncate">
        {line}
      </p>
      {canReconnectOf(snapshot) ? (
        <Button size="sm" variant="ghost" onClick={onReconnect}>
          Reconnect now
        </Button>
      ) : null}
    </div>
  )
}
