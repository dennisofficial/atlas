import { useState } from 'react'

export const useRetryPending = (onRetry: () => Promise<boolean>) => {
  const [pending, setPending] = useState(false)

  const handleRetry = async () => {
    if (pending) return
    setPending(true)
    const accepted = await onRetry().catch(() => false)
    if (!accepted) setPending(false)
  }

  return { pending, handleRetry }
}
