import { createApiClient } from '@dltech/atlas-api-router'
import { MAX_OPERATOR_ANSWER_LENGTH } from '@dltech/atlas-wire/web'
import { describe, expect, it } from 'bun:test'

import { answerOperatorRequest, type OperatorAnswerBody } from '../operator-answer'

const apiCapturing = (failure?: unknown) => {
  const bodies: OperatorAnswerBody[] = []
  const signals: (AbortSignal | undefined)[] = []
  return {
    bodies,
    signals,
    api: {
      operatorRequests: {
        answer: {
          mutate: async (body: OperatorAnswerBody, options?: { signal?: AbortSignal }) => {
            bodies.push(body)
            signals.push(options?.signal)
            if (failure !== undefined) throw failure
          },
        },
      },
    },
  }
}

type Reply = { status: number; message?: string; details?: Record<string, unknown> }

const clientOf = (reply: Reply) => {
  const requests: string[] = []
  const fetchFn: typeof fetch = Object.assign(
    async (target: string | URL | Request) => {
      requests.push(String(target))
      if (reply.status < 400) return Response.json({ result: { data: null } })
      return Response.json(
        {
          error: {
            message: reply.message ?? '',
            code: -32603,
            data: {
              code: 'REFUSED',
              httpStatus: reply.status,
              ...(reply.details === undefined ? {} : { details: reply.details }),
            },
          },
        },
        { status: reply.status },
      )
    },
    { preconnect: () => undefined },
  )
  return { requests, api: createApiClient({ baseUrl: 'https://test.example', fetchFn }) }
}

describe('answerOperatorRequest', () => {
  it('posts the session, the call and the value', async () => {
    const { api, bodies } = apiCapturing()

    const result = await answerOperatorRequest({
      api,
      body: { sessionId: 'ses_1', callId: 'call_1', value: 'hunter2' },
    })

    expect(result).toEqual({ ok: true })
    expect(bodies).toEqual([{ sessionId: 'ses_1', callId: 'call_1', value: 'hunter2' }])
  })

  it('posts the cancel flag when the operator declines', async () => {
    const { api, bodies } = apiCapturing()

    await answerOperatorRequest({
      api,
      body: { sessionId: 'ses_1', callId: 'call_1', cancel: true },
    })

    expect(bodies).toEqual([{ sessionId: 'ses_1', callId: 'call_1', cancel: true }])
  })

  it('bounds the post with an abort signal', async () => {
    const { api, signals } = apiCapturing()

    await answerOperatorRequest({
      api,
      body: { sessionId: 'ses_1', callId: 'call_1', value: 'hunter2' },
    })

    expect(signals[0]).toBeInstanceOf(AbortSignal)
    expect(signals[0]?.aborted).toBe(false)
  })

  it('says the host could not be reached when the post timed out', async () => {
    const { api } = apiCapturing(new DOMException('The operation timed out.', 'TimeoutError'))

    const result = await answerOperatorRequest({
      api,
      body: { sessionId: 'ses_1', callId: 'call_1', cancel: true },
    })

    expect(result).toEqual({ ok: false, reason: 'the agent host could not be reached' })
  })

  it('sends an answer that is exactly at the limit', async () => {
    const { api, bodies } = apiCapturing()
    const value = 'x'.repeat(MAX_OPERATOR_ANSWER_LENGTH)

    const result = await answerOperatorRequest({
      api,
      body: { sessionId: 'ses_1', callId: 'call_1', value },
    })

    expect(result).toEqual({ ok: true })
    expect(bodies).toHaveLength(1)
  })

  it('refuses an answer over the limit without touching the api', async () => {
    const { api, bodies } = apiCapturing()

    const result = await answerOperatorRequest({
      api,
      body: {
        sessionId: 'ses_1',
        callId: 'call_1',
        value: 'x'.repeat(MAX_OPERATOR_ANSWER_LENGTH + 1),
      },
    })

    expect(result).toEqual({
      ok: false,
      reason:
        'Your answer is 65,537 characters. The limit is 65,536. Shorten the answer and try again.',
    })
    expect(bodies).toHaveLength(0)
  })

  it('says the host could not be reached when the failure carried no status', async () => {
    const { api } = apiCapturing(new Error('offline'))

    const result = await answerOperatorRequest({
      api,
      body: { sessionId: 'ses_1', callId: 'call_1', value: 'hunter2' },
    })

    expect(result).toEqual({ ok: false, reason: 'the agent host could not be reached' })
  })

  it('shows the reason the host gave for refusing the answer', async () => {
    const { api } = clientOf({
      status: 409,
      details: { message: 'the request was already answered' },
    })

    const result = await answerOperatorRequest({
      api,
      body: { sessionId: 'ses_1', callId: 'call_1', value: 'hunter2' },
    })

    expect(result).toEqual({ ok: false, reason: 'the request was already answered' })
  })

  it('falls back to the transport message when the host sent no detail', async () => {
    const { api } = clientOf({ status: 400, message: 'the answer arrived without a value' })

    const result = await answerOperatorRequest({
      api,
      body: { sessionId: 'ses_1', callId: 'call_1', value: 'hunter2' },
    })

    expect(result).toEqual({ ok: false, reason: 'the answer arrived without a value' })
  })

  it('takes the specific reason out of a validation list before the generic message', async () => {
    const { api } = clientOf({
      status: 400,
      message: 'the answer was refused (400)',
      details: { message: ['value is too long'] },
    })

    const result = await answerOperatorRequest({
      api,
      body: { sessionId: 'ses_1', callId: 'call_1', value: 'hunter2' },
    })

    expect(result).toEqual({ ok: false, reason: 'value is too long' })
  })
})
