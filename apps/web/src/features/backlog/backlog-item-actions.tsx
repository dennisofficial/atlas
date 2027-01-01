'use client'

import { Ellipsis, MessageSquare, Play } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'

import { sessionToOpenOf } from '@dltech/atlas-client/backlog'
import { EBacklogState, isClosedBacklogState } from '@dltech/atlas-core'
import type { BacklogItemView, BacklogTargetState } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@dltech/atlas-ui/components/dropdown-menu'

import { sessionHref } from '@/features/shell/session-rows'
import { messageOf } from '@/features/threads/data/message-of'

import { BacklogNoteDialog, type BacklogNotePrompt } from './backlog-note-dialog'
import {
  useReleaseBacklogItem,
  useStartBacklogItem,
  useTalkAboutBacklogItem,
  useUpdateBacklogItem,
} from './data/backlog-api'

const reported = <T,>(call: Promise<T>): Promise<T> =>
  call.catch((failure: unknown) => {
    toast.error(messageOf(failure))
    throw failure
  })

export function BacklogItemActions({
  item,
  onEdit,
}: {
  item: BacklogItemView
  onEdit: () => void
}) {
  const router = useRouter()
  const start = useStartBacklogItem()
  const talk = useTalkAboutBacklogItem()
  const update = useUpdateBacklogItem()
  const release = useReleaseBacklogItem()
  const [prompt, setPrompt] = useState<BacklogNotePrompt | null>(null)
  const key = { projectId: item.projectId, number: item.number }
  const closed = isClosedBacklogState(item.state)
  const startable = item.state === EBacklogState.Found
  const sessionId = sessionToOpenOf(item)

  const open = ({ sessionId: opened }: { sessionId: string }) => router.push(sessionHref(opened))
  const move = (to: BacklogTargetState) => reported(update.mutateAsync({ ...key, to }))

  const handleStart = () => void reported(start.mutateAsync(key)).then(open, () => undefined)
  const handleAsk = () =>
    setPrompt({
      title: `Talk about #${item.number}`,
      description: 'A new session opens with this item as context. It does not take the item.',
      label: 'What do you want to know?',
      action: 'Start session',
      send: (text) => reported(talk.mutateAsync({ ...key, text })).then(open),
    })
  const handleTalk = () => {
    if (sessionId === undefined) return handleAsk()
    open({ sessionId })
  }
  const handleDrop = () =>
    setPrompt({
      title: `Drop #${item.number}`,
      description: 'The item keeps this reason, so agents do not add it again.',
      label: 'Why is this not worth doing?',
      action: 'Drop item',
      send: (reason) => move({ state: EBacklogState.Dropped, reason }),
    })
  const handleShip = () => void move({ state: EBacklogState.Shipped }).catch(() => undefined)
  const handleReopen = () => void move({ state: EBacklogState.Found }).catch(() => undefined)
  const handleRelease = () => void reported(release.mutateAsync(key)).catch(() => undefined)
  const handleClose = () => setPrompt(null)

  return (
    <div className="flex items-center gap-2">
      {startable ? (
        <Button size="sm" onClick={handleStart} disabled={start.isPending}>
          <Play data-icon="inline-start" />
          Start a session
        </Button>
      ) : null}
      <Button size="sm" variant="outline" onClick={handleTalk}>
        <MessageSquare data-icon="inline-start" />
        {sessionId === undefined ? 'Talk about it' : 'Open session'}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button size="icon-sm" variant="ghost" aria-label="More actions" />}
        >
          <Ellipsis />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onClick={onEdit}>Edit</DropdownMenuItem>
          {sessionId === undefined ? null : (
            <DropdownMenuItem onClick={handleAsk}>Ask in a new session</DropdownMenuItem>
          )}
          {item.sessionId === null ? null : (
            <DropdownMenuItem onClick={handleRelease}>Release from its session</DropdownMenuItem>
          )}
          {closed ? (
            <DropdownMenuItem onClick={handleReopen}>Reopen</DropdownMenuItem>
          ) : (
            <>
              <DropdownMenuItem onClick={handleShip}>Mark as shipped</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={handleDrop}>
                Drop
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <BacklogNoteDialog prompt={prompt} onClose={handleClose} />
    </div>
  )
}
