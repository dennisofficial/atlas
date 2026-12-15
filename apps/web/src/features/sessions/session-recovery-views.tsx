'use client'

import { Button } from '@dltech/atlas-ui/components/button'

export function SessionPending() {
  return (
    <div
      role="status"
      data-session-pending
      className="flex min-h-0 flex-1 items-center justify-center p-6 text-sm text-muted-foreground"
    >
      Loading session…
    </div>
  )
}

export function SessionUnavailable({
  onRetry,
  retrying = false,
}: {
  onRetry: () => void
  retrying?: boolean
}) {
  return (
    <div
      role="alert"
      data-session-unavailable
      className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center"
    >
      <p className="text-sm text-muted-foreground">This session could not be loaded.</p>
      <Button size="sm" variant="outline" disabled={retrying} onClick={onRetry}>
        {retrying ? 'Retrying…' : 'Retry'}
      </Button>
    </div>
  )
}
