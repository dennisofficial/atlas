'use client'

import type { Event, RecordEvent } from '@dltech/atlas-core'

import { OperatorInputCard } from '@/features/threads/operator-input-card'

import { useOperatorRequestAnswer } from './data/use-operator-request'

export function OperatorRequestDock({
  sessionId,
  request,
  events,
  sandboxWaking,
}: {
  sessionId: string
  request: { callId: string; prompt: string } | null
  events: readonly (Event | RecordEvent)[]
  sandboxWaking: boolean
}) {
  const answer = useOperatorRequestAnswer({ sessionId, request, events, sandboxWaking })
  if (request === null) return null
  return (
    <OperatorInputCard
      key={request.callId}
      description={request.prompt}
      submitting={answer.submitting}
      cancelling={answer.cancelling}
      progress={answer.progress}
      {...(answer.error === undefined ? {} : { error: answer.error })}
      onSubmit={answer.handleSubmit}
      onCancel={answer.handleCancel}
    />
  )
}
