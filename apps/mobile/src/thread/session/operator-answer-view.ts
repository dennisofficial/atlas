import type { OperatorRequestEntry } from '@dltech/atlas-client/transcript'
import type { Event, RecordEvent } from '@dltech/atlas-core'
import {
  answerProgressLabelOf,
  answerProgressTextOf,
  answerReceiptOf,
  EAnswerProgress,
  pendingOperatorRequestOf,
} from '@dltech/atlas-plugin-operator/client'

export enum EAnswerPhase {
  Sending = 'sending',
  Sent = 'sent',
  Failed = 'failed',
}

export type OperatorAnswerState = {
  callId: string
  phase: EAnswerPhase
  cancel: boolean
  error?: string | undefined
}

export type PendingOperatorAnswer = {
  callId: string
  prompt: string
  shell: boolean
}

export type OperatorAnswerView = {
  request: PendingOperatorAnswer | null
  sending: boolean
  declining: boolean
  label: string
  progress: string | undefined
  error: string | undefined
}

const IDLE_LABEL = 'Answer'

const requestOf = (entry: OperatorRequestEntry): PendingOperatorAnswer => ({
  callId: entry.callId,
  prompt: entry.prompt,
  shell: entry.shellId !== undefined,
})

const progressOf = (args: {
  answer: OperatorAnswerState | null
  received: boolean
}): EAnswerProgress | null => {
  if (args.received) return EAnswerProgress.Received
  if (args.answer?.phase === EAnswerPhase.Sending) return EAnswerProgress.Posting
  if (args.answer?.phase === EAnswerPhase.Sent) return EAnswerProgress.Sent
  return null
}

export const operatorAnswerViewOf = (args: {
  events: readonly (Event | RecordEvent)[]
  answer: OperatorAnswerState | null
  sandboxWaking: boolean
}): OperatorAnswerView => {
  const entry = pendingOperatorRequestOf({ events: args.events })
  if (entry === null) {
    return {
      request: null,
      sending: false,
      declining: false,
      label: IDLE_LABEL,
      progress: undefined,
      error: undefined,
    }
  }

  const request = requestOf(entry)
  const current = args.answer !== null && args.answer.callId === entry.callId ? args.answer : null
  const received = answerReceiptOf({ events: args.events, callId: entry.callId }) !== null
  const progress = progressOf({ answer: current, received })
  if (progress !== null) {
    return {
      request,
      sending: true,
      declining: progress === EAnswerProgress.Posting && current?.cancel === true,
      label: answerProgressLabelOf(progress),
      progress: answerProgressTextOf({ progress, sandboxWaking: args.sandboxWaking }),
      error: undefined,
    }
  }
  return {
    request,
    sending: false,
    declining: false,
    label: IDLE_LABEL,
    progress: undefined,
    error: current?.phase === EAnswerPhase.Failed ? current.error : undefined,
  }
}
