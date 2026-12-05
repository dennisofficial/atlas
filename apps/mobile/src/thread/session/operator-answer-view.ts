import type { OperatorRequestEntry } from '@dltech/atlas-client/transcript'
import type { Event, RecordEvent } from '@dltech/atlas-core'
import {
  answerReceiptOf,
  answerWaitTextOf,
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
  error: string | undefined
}

const IDLE_LABEL = 'Answer'
const POSTING_LABEL = 'Sending…'

const requestOf = (entry: OperatorRequestEntry): PendingOperatorAnswer => ({
  callId: entry.callId,
  prompt: entry.prompt,
  shell: entry.shellId !== undefined,
})

const isPosting = (answer: OperatorAnswerState | null): boolean =>
  answer?.phase === EAnswerPhase.Sending || answer?.phase === EAnswerPhase.Sent

export const operatorAnswerViewOf = (args: {
  events: readonly (Event | RecordEvent)[]
  answer: OperatorAnswerState | null
  sandboxWaking: boolean
}): OperatorAnswerView => {
  const entry = pendingOperatorRequestOf({ events: args.events })
  if (entry === null) {
    return { request: null, sending: false, declining: false, label: IDLE_LABEL, error: undefined }
  }

  const request = requestOf(entry)
  const current = args.answer !== null && args.answer.callId === entry.callId ? args.answer : null
  const receipt = answerReceiptOf({ events: args.events, callId: entry.callId })
  if (receipt !== null) {
    return {
      request,
      sending: true,
      declining: false,
      label: answerWaitTextOf({ sandboxWaking: args.sandboxWaking }),
      error: undefined,
    }
  }
  if (isPosting(current)) {
    return {
      request,
      sending: true,
      declining: current?.cancel === true,
      label: POSTING_LABEL,
      error: undefined,
    }
  }
  return {
    request,
    sending: false,
    declining: false,
    label: IDLE_LABEL,
    error: current?.phase === EAnswerPhase.Failed ? current.error : undefined,
  }
}
