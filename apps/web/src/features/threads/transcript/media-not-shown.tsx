'use client'

import { CaptureRetry } from './capture-retry'

export function MediaNotShown({
  path,
  reason,
  onRetry,
}: {
  path: string
  reason: string
  onRetry?: (() => void) | undefined
}) {
  return (
    <span
      data-slot="local-image-missing"
      className="my-2 flex flex-col gap-0.5 text-muted-foreground text-xs"
    >
      <span>{reason}</span>
      <code className="break-all">{path}</code>
      {onRetry === undefined ? null : <CaptureRetry onRetry={onRetry} />}
    </span>
  )
}
