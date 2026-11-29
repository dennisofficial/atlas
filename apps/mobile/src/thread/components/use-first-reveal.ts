import { useCallback, useEffect, useRef, useState } from 'react'

export const REVEAL_DEADLINE_MS = 250

export const useFirstReveal = ({
  threadId,
  waiting,
}: {
  threadId: string | undefined
  waiting: boolean
}) => {
  const [revealedThread, setRevealedThread] = useState<{ threadId: string | undefined } | null>(
    null,
  )
  const revealed = revealedThread !== null && revealedThread.threadId === threadId
  const revealedRef = useRef(revealed)
  revealedRef.current = revealed

  const reveal = useCallback(() => {
    if (revealedRef.current) return
    revealedRef.current = true
    setRevealedThread({ threadId })
  }, [threadId])

  useEffect(() => {
    if (!waiting || revealed) return
    const timer = setTimeout(reveal, REVEAL_DEADLINE_MS)
    return () => clearTimeout(timer)
  }, [waiting, revealed, reveal])

  return { revealed, reveal }
}
