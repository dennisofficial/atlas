import { detailsOf, httpStatusOf } from '@dltech/atlas-api-router'
import {
  OPERATOR_ANSWER_POST_TIMEOUT_MS,
  answerLengthErrorOf,
  answerRefusalOf,
} from '@dltech/atlas-plugin-operator/client'
import { MAX_OPERATOR_ANSWER_LENGTH } from '@dltech/atlas-wire/web'

export type OperatorAnswerBody =
  | { sessionId: string; callId: string; value: string }
  | { sessionId: string; callId: string; cancel: true }

export type OperatorAnswerApi = {
  operatorRequests: {
    answer: {
      mutate(body: OperatorAnswerBody, options?: { signal?: AbortSignal }): Promise<unknown>
    }
  }
}

export type OperatorAnswerResult = { ok: true } | { ok: false; reason: string }

const refusalReasonOf = (failure: unknown): string =>
  answerRefusalOf({
    status: httpStatusOf(failure),
    reason: [detailsOf(failure)?.message, failure instanceof Error ? failure.message : undefined],
  })

const lengthRefusalOf = (body: OperatorAnswerBody): string | undefined =>
  'value' in body
    ? answerLengthErrorOf({ length: body.value.length, limit: MAX_OPERATOR_ANSWER_LENGTH })
    : undefined

export const answerOperatorRequest = async (args: {
  api: OperatorAnswerApi
  body: OperatorAnswerBody
}): Promise<OperatorAnswerResult> => {
  const reason = lengthRefusalOf(args.body)
  if (reason !== undefined) return { ok: false, reason }
  try {
    await args.api.operatorRequests.answer.mutate(args.body, {
      signal: AbortSignal.timeout(OPERATOR_ANSWER_POST_TIMEOUT_MS),
    })
    return { ok: true }
  } catch (failure) {
    return { ok: false, reason: refusalReasonOf(failure) }
  }
}
