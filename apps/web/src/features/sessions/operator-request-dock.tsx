'use client'

import type { ReactNode } from 'react'

import type { Event, RecordEvent } from '@dltech/atlas-core'

import { OperatorInputCard } from '@/features/threads/operator-input-card'

import { useOperatorRequestAnswer } from './data/use-operator-request'

export function SessionRequestStack({ children }: { children: ReactNode }) {
  return (
    <div className="-m-px grid max-h-[50dvh] auto-rows-max grid-cols-1 gap-2 overflow-y-auto p-px empty:hidden">
      {children}
    </div>
  )
}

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
