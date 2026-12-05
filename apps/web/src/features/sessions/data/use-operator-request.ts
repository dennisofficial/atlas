import { useMemo, useRef, useState } from 'react'

import type { Event, RecordEvent } from '@dltech/atlas-core'
import {
  type AnswerReceipt,
  answerReceiptOf,
  answerWaitTextOf,
} from '@dltech/atlas-plugin-operator/client'

import {
  answerOperatorRequest,
  cancelOperatorRequest,
  type OperatorAnswerKey,
  type OperatorAnswerResult,
} from '@/features/threads/data/operator-answer'

export const OPERATOR_ANSWER_SENDING = 'Sending…'
export const OPERATOR_ANSWER_SENT = 'Answer sent. Waiting for the session to confirm.'

export enum EAnswerAction {
  Answer = 'answer',
  Cancel = 'cancel',
}

type EAnswerPhase = 'sending' | 'sent' | 'failed'

export type LocalAnswer = {
  callId: string
  action: EAnswerAction
  phase: EAnswerPhase
  error?: string | undefined
}

export type AnswerProgress = {
  submitting: boolean
  cancelling: boolean
  progress: string | undefined
  error: string | undefined
}

export const answerProgressOf = (args: {
  local: LocalAnswer | null
  receipt: AnswerReceipt | null
  sandboxWaking: boolean
}): AnswerProgress => {
  const { local, receipt } = args
  if (receipt !== null) {
    return {
      submitting: true,
      cancelling: false,
      progress: answerWaitTextOf({ sandboxWaking: args.sandboxWaking }),
      error: undefined,
    }
  }
  if (local === null)
    return { submitting: false, cancelling: false, progress: undefined, error: undefined }
  if (local.phase === 'failed') {
    return { submitting: false, cancelling: false, progress: undefined, error: local.error }
  }
  return {
    submitting: true,
    cancelling: local.phase === 'sending' && local.action === EAnswerAction.Cancel,
    progress: local.phase === 'sending' ? OPERATOR_ANSWER_SENDING : OPERATOR_ANSWER_SENT,
    error: undefined,
  }
}

export type OperatorRequestAnswerArgs = {
  sessionId: string
  request: { callId: string; prompt: string } | null
  events: readonly (Event | RecordEvent)[]
  sandboxWaking: boolean
}

export function useOperatorRequestAnswer(args: OperatorRequestAnswerArgs) {
  const [answer, setAnswer] = useState<LocalAnswer | null>(null)
  const inFlight = useRef<string | null>(null)
  const callId = args.request?.callId
  const receipt = useMemo(
    () => (callId === undefined ? null : answerReceiptOf({ events: args.events, callId })),
    [args.events, callId],
  )
  const local = answer !== null && answer.callId === callId ? answer : null
  const progress = answerProgressOf({ local, receipt, sandboxWaking: args.sandboxWaking })

  const send = ({
    action,
    work,
  }: {
    action: EAnswerAction
    work: (key: OperatorAnswerKey) => Promise<OperatorAnswerResult>
  }) => {
    if (callId === undefined || progress.submitting || inFlight.current === callId) return
    inFlight.current = callId
    setAnswer({ callId, action, phase: 'sending' })
    void work({ sessionId: args.sessionId, callId }).then((result) => {
      if (!result.ok) inFlight.current = null
      setAnswer(
        result.ok
          ? { callId, action, phase: 'sent' }
          : { callId, action, phase: 'failed', error: result.reason },
      )
    })
  }

  return {
    ...progress,
    handleSubmit: (value: string) =>
      send({
        action: EAnswerAction.Answer,
        work: (key) => answerOperatorRequest({ ...key, value }),
      }),
    handleCancel: () =>
      send({ action: EAnswerAction.Cancel, work: (key) => cancelOperatorRequest(key) }),
  }
}
