import { ELane, saidBody, type EventDraft, type SaidBody } from '@dltech/atlas-core'

import type { SendInput } from './types'

/** The lane a `send` message belongs to: operator or agent text, a notice, or untrusted data. */
export type SendLane = Extract<ELane, ELane.Operator | ELane.Agent | ELane.Notice | ELane.Untrusted>

/** Store a message as plain text and the fields its lane needs; the envelope is built at assembly. */
export const laneDraftOf = (input: SendInput): EventDraft => {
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
