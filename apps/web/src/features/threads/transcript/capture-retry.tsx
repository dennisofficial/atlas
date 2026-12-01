'use client'

import { Button } from '@dltech/atlas-ui/components/button'

export function CaptureRetry({ onRetry }: { onRetry: () => void }) {
  return (
    <Button variant="ghost" size="xs" className="ml-1" onClick={onRetry}>
      Retry
    </Button>
  )
}
