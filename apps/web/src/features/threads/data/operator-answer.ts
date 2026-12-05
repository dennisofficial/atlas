import { detailsOf, httpStatusOf } from '@dltech/atlas-api-router'
import {
  OPERATOR_ANSWER_POST_TIMEOUT_MS,
  answerLengthErrorOf,
  answerRefusalOf,
} from '@dltech/atlas-plugin-operator/client'
import { MAX_OPERATOR_ANSWER_LENGTH } from '@dltech/atlas-wire/web'

import { api } from '@/lib/api-client'

export type OperatorAnswerResult = { ok: true } | { ok: false; reason: string }

export type OperatorAnswerKey = { sessionId: string; callId: string }

export type AnswerOperatorRequestArgs = OperatorAnswerKey & { value: string }

export type CancelOperatorRequestArgs = OperatorAnswerKey

type AnswerBody = (OperatorAnswerKey & { value: string }) | (OperatorAnswerKey & { cancel: true })

const refusalReasonOf = (failure: unknown): string =>
  answerRefusalOf({
    status: httpStatusOf(failure),
    reason: [detailsOf(failure)?.message, failure instanceof Error ? failure.message : undefined],
  })

const lengthRefusalOf = ({ value }: { value: string }): string | undefined =>
  answerLengthErrorOf({ length: value.length, limit: MAX_OPERATOR_ANSWER_LENGTH })

const answerOf = async (body: AnswerBody): Promise<OperatorAnswerResult> => {
  if ('value' in body) {
    const reason = lengthRefusalOf({ value: body.value })
    if (reason !== undefined) return { ok: false, reason }
  }
  try {
    await api.operatorRequests.answer.mutate(body, {
      signal: AbortSignal.timeout(OPERATOR_ANSWER_POST_TIMEOUT_MS),
    })
    return { ok: true }
  } catch (failure) {
    return { ok: false, reason: refusalReasonOf(failure) }
  }
}

export async function answerOperatorRequest(
  args: AnswerOperatorRequestArgs,
): Promise<OperatorAnswerResult> {
  return answerOf({ sessionId: args.sessionId, callId: args.callId, value: args.value })
}

export async function cancelOperatorRequest(
  args: CancelOperatorRequestArgs,
): Promise<OperatorAnswerResult> {
  return answerOf({ sessionId: args.sessionId, callId: args.callId, cancel: true })
}
