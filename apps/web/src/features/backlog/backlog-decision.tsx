'use client'

import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import type { BacklogItemSummary } from '@dltech/atlas-protocol'

import { sessionHref } from '@/features/shell/session-rows'
import { messageOf } from '@/features/threads/data/message-of'

import { type BacklogAnswer, BacklogDecisionCard } from './backlog-decision-card'
import { useAnswerBacklogItem } from './data/backlog-api'

export function BacklogDecision({
  item,
  context,
  onOpenItem,
}: {
  item: BacklogItemSummary
  context?: string | undefined
  onOpenItem?: (() => void) | undefined
}) {
  const router = useRouter()
  const send = useAnswerBacklogItem()
  const { projectId, number } = item

  const handleAnswer = (answer: BacklogAnswer) => {
    send
      .mutateAsync({ projectId, number, ...answer })
      .then(({ sessionId }) => {
        if (sessionId === null) {
          toast.success('Answer saved. The next session that takes the item reads it.')
          return
        }
        toast.success(`Answer sent. The session continues with #${number}.`, {
          action: { label: 'Open session', onClick: () => router.push(sessionHref(sessionId)) },
        })
      })
      .catch((failure: unknown) => toast.error(messageOf(failure)))
  }

  return (
    <BacklogDecisionCard
      item={item}
      context={context}
      pending={send.isPending}
      onAnswer={handleAnswer}
      onOpenItem={onOpenItem}
    />
  )
}
