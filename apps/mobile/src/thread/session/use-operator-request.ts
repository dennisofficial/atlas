import { isWakingSandbox, type SessionSnapshot } from '@dltech/atlas-client/stream'
import { useCallback, useMemo, useRef, useState } from 'react'

import {
  answerOperatorRequest,
  type OperatorAnswerApi,
  type OperatorAnswerBody,
} from './operator-answer'
import {
  EAnswerPhase,
  operatorAnswerViewOf,
  type OperatorAnswerState,
  type PendingOperatorAnswer,
} from './operator-answer-view'

export type OperatorRequestControl = {
  request: PendingOperatorAnswer | null
  sending: boolean
  declining: boolean
  label: string
  progress: string | undefined
  error: string | undefined
  handleAnswer: (value: string) => void
  handleDecline: () => void
}

export const useOperatorRequest = (args: {
  api: OperatorAnswerApi | undefined
  sessionId: string
  snapshot: Pick<SessionSnapshot, 'foldable' | 'status'>
}): OperatorRequestControl => {
  const { api, sessionId } = args
  const events = args.snapshot.foldable
  const sandboxWaking = isWakingSandbox(args.snapshot.status)
  const [answer, setAnswer] = useState<OperatorAnswerState | null>(null)
  const inFlight = useRef<string | null>(null)
  const view = useMemo(
    () => operatorAnswerViewOf({ events, answer, sandboxWaking }),
    [events, answer, sandboxWaking],
  )
  const callId = view.request?.callId
  const busy = view.sending

  const answerWith = useCallback(
    (body: OperatorAnswerBody) => {
      if (api === undefined || busy || inFlight.current === body.callId) return
      const cancel = 'cancel' in body
      inFlight.current = body.callId
      setAnswer({ callId: body.callId, phase: EAnswerPhase.Sending, cancel })
      void answerOperatorRequest({ api, body }).then((result) => {
        inFlight.current = null
        setAnswer(
          result.ok
            ? { callId: body.callId, phase: EAnswerPhase.Sent, cancel }
            : { callId: body.callId, phase: EAnswerPhase.Failed, cancel, error: result.reason },
        )
      })
    },
    [api, busy],
  )

  const handleAnswer = useCallback(
    (value: string) => {
      if (callId === undefined) return
      answerWith({ sessionId, callId, value })
    },
    [answerWith, sessionId, callId],
  )

  const handleDecline = useCallback(() => {
    if (callId === undefined) return
    answerWith({ sessionId, callId, cancel: true })
  }, [answerWith, sessionId, callId])

  return { ...view, handleAnswer, handleDecline }
}
