'use client'

import { ArchiveIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@dltech/atlas-ui/components/button'

import { messageOf } from '@/features/threads/data/message-of'

import { archiveSession } from './data/sessions-api'

export const ARCHIVED_BANNER_TOP_INSET = '6rem'

export function ArchivedBanner({
  sessionId,
  archived,
  unarchive = archiveSession,
}: {
  sessionId: string
  archived: boolean
  unarchive?: (args: { sessionId: string; archived: boolean }) => Promise<unknown>
}) {
  const [pending, setPending] = useState(false)
  if (!archived) return null

  const handleUnarchive = async () => {
    if (pending) return
    setPending(true)
    try {
      await unarchive({ sessionId, archived: false })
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
      className="absolute inset-x-0 top-14 z-10 flex h-10 items-center gap-2 border-b border-border/60 bg-muted/60 px-4 backdrop-blur-md"
    >
      <ArchiveIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
        This session is archived.
      </span>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => void handleUnarchive()}>
        Unarchive
      </Button>
    </section>
  )
}
