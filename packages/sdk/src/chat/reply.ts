import { Actions, Button, Card, CardText, type SentMessage } from 'chat'
import { ETurnStatus, type TurnOutcome } from '@dltech/atlas-agent'

import type { Redact } from '../redact'
import type { TurnResult } from '../types'
import type { ChatThread } from './types'

export const APPROVE_ACTION = 'atlas-approve'

export const DENY_ACTION = 'atlas-deny'

export const approvalCardOf = (args: { callId: string; reason: string }) =>
  Card({
    title: 'Approve a tool call',
    children: [
      CardText(args.reason === '' ? 'The agent wants to run a tool.' : args.reason),
      Actions([
        Button({ id: APPROVE_ACTION, label: 'Approve', style: 'primary', value: args.callId }),
        Button({ id: DENY_ACTION, label: 'Deny', style: 'danger', value: args.callId }),
      ]),
    ],
  })

export const approvalTextOf = (args: { reason: string }): string =>
  args.reason === ''
    ? 'The agent paused for tool approval. Approvals are off in this bridge, so the tool will not run.'
    : `The agent paused for tool approval: ${args.reason} Approvals are off in this bridge, so the tool will not run.`

const redactedText = (args: { value: string; redact: Redact }): string => {
  const redacted = args.redact(args.value, { kind: 'text' })
  return typeof redacted === 'string' ? redacted : args.value
}

/** Replace the streamed message with the stored reply, then ask for a pending approval. */
export const settleTurn = async (args: {
  thread: ChatThread
  sent: SentMessage
  result: TurnResult
  redact: Redact
  streamed: boolean
  interactive: boolean
}): Promise<void> => {
  const outcome: TurnOutcome = args.result
  if (outcome.status === ETurnStatus.Failed) {
    const message = redactedText({ value: outcome.message, redact: args.redact })
    await args.sent.edit(`The agent failed: ${message}`)
    return
  }
  const text = args.result.text
  if (text !== undefined && text !== '')
    await args.sent.edit(redactedText({ value: text, redact: args.redact }))
  else if (!args.streamed) await args.sent.delete()
  if (outcome.status !== ETurnStatus.Paused) return
  const callId = String(outcome.callId)
  const reason = redactedText({ value: outcome.reason, redact: args.redact })
  if (!args.interactive) {
    await args.thread.post(approvalTextOf({ reason }))
    return
  }
  await args.thread.post(approvalCardOf({ callId, reason }))
}
