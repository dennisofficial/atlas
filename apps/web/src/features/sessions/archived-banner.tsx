'use client'

import { ArchiveIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@dltech/atlas-ui/components/button'

import { messageOf } from '@/features/threads/data/message-of'

import { restoreSession } from './data/archived-sessions-api'

export const ARCHIVED_BANNER_TOP_INSET = '7rem'

const MESSAGE = 'Archived. After restore, your next message starts a new sandbox.'

const restoreDefault = async (args: { sessionId: string; archived: boolean }) =>
  restoreSession(args.sessionId)

export function ArchivedBanner({
  sessionId,
  archived,
  sandboxRemoved = false,
  restore = restoreDefault,
  onRestored,
}: {
  sessionId: string
  archived: boolean
  sandboxRemoved?: boolean
  restore?: (args: { sessionId: string; archived: boolean }) => Promise<unknown>
  onRestored?: () => void
}) {
  const [pending, setPending] = useState(false)
  if (!archived) return null

  const handleRestore = async () => {
    if (pending) return
    setPending(true)
    try {
      await restore({ sessionId, archived: false })
      onRestored?.()
    } catch (failure) {
      toast.error(messageOf(failure))
    } finally {
      setPending(false)
    }
  }

  return (
    <section
      aria-label="Archived session"
      data-session-archived
      className="absolute inset-x-0 top-14 z-10 flex h-14 items-center gap-2 border-b border-border/60 bg-muted/60 px-4 backdrop-blur-md"
    >
      <ArchiveIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 text-xs text-muted-foreground">
        {sandboxRemoved ? MESSAGE : 'This session is archived. Restore it to continue.'}
      </span>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => void handleRestore()}>
        {pending ? 'Restoring…' : 'Restore'}
      </Button>
    </section>
  )
}
