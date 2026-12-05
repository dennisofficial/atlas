import type { RecordEvent } from '@dltech/atlas-core'
import { answerReceiptOf, answerWaitTextOf } from '@dltech/atlas-plugin-operator/client'

import type {
  OperatorInputReady,
  OperatorInputState,
  OperatorInputRequestView,
} from '../ui/operator-input-state'
import type { PendingOperatorRequest } from './operator-request'

export const operatorRequestViewOf = (
  request: PendingOperatorRequest,
): OperatorInputRequestView => ({
  requestId: request.callId,
  description: request.prompt,
})

export const awaitingStateOf = (args: {
  request: PendingOperatorRequest
  typed?: string
  failure?: string | null
}): OperatorInputReady => ({
  kind: 'awaiting',
  request: operatorRequestViewOf(args.request),
  typed: args.typed ?? '',
  failure: args.failure ?? null,
})

export const deliveringStateOf = (args: {
  request: OperatorInputRequestView
  typed: string
}): OperatorInputState => ({ kind: 'delivering', request: args.request, typed: args.typed })

export const sentStateOf = (args: {
  request: OperatorInputRequestView
  typed: string
}): OperatorInputState => ({ kind: 'sent', request: args.request, typed: args.typed })

export const failedStateOf = (args: {
  request: OperatorInputRequestView
  typed: string
  reason: string
}): OperatorInputReady => ({
  kind: 'awaiting',
  request: args.request,
  typed: args.typed,
  failure: args.reason,
})

export const operatorInputViewOf = (args: {
  local: OperatorInputState | null
  events: readonly RecordEvent[]
  sandboxWaking: boolean
}): OperatorInputState | null => {
  const { local } = args
  if (local === null) return null
  const receipt = answerReceiptOf({ events: args.events, callId: local.request.requestId })
  if (receipt === null) return local
  return {
    kind: 'received',
    request: local.request,
    typed: local.typed,
    waitText: answerWaitTextOf({ sandboxWaking: args.sandboxWaking }),
  }
}

export const requestChanged = (args: {
  before: OperatorInputState | null
  callId: string | null
}): boolean => {
  if (args.callId === null) return args.before !== null
  return args.before?.request.requestId !== args.callId
}
