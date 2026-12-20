import { ELane, saidBody, type EventDraft, type SaidBody } from '@dltech/atlas-core'

import { SdkInputError } from './errors'
import type { SendInput } from './types'

/** The lane a `send` message belongs to: operator or agent text, a notice, or untrusted data. */
export type SendLane = Extract<ELane, ELane.Operator | ELane.Agent | ELane.Notice | ELane.Untrusted>

/** Refuse a message that is neither text nor an object with text, before a turn starts. */
export const assertSendInput = (input: SendInput): void => {
  if (typeof input === 'string') return
  if (input !== null && typeof input === 'object' && typeof input.text === 'string') return
  throw new SdkInputError(
    'send takes a string or an object with a text string, such as { text: "hello" }; check the request body before you call it',
  )
}

/** Store a message as plain text and the fields its lane needs; the envelope is built at assembly. */
export const laneDraftOf = (input: SendInput): EventDraft => {
  assertSendInput(input)
  if (typeof input === 'string') return saidBody({ text: input })

  const { lane, from, ...said } = input
  const body: SaidBody = saidBody(said)
  const chosen = lane ?? ELane.Operator
  if (chosen === ELane.Operator) return body

  return {
    ...body,
    lane: chosen,
    ...(from === undefined ? {} : { sender: { session: from } }),
  }
}
