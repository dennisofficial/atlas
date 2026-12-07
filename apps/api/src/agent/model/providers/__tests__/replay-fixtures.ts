import { draftsFor } from '@dltech/atlas-agent'
import {
  messagesFromEvents,
  stampDrafts,
  toEventId,
  toRunId,
  toThreadId,
  type EventDraft,
  type Message,
  type ModelStepResult,
} from '@dltech/atlas-core'

const THREAD = toThreadId('thread-replay')

const logOf = (drafts: readonly EventDraft[]) =>
  stampDrafts({
    drafts,
    envelopes: drafts.map((_draft, index) => ({
      id: toEventId(`event-${index + 1}`),
      seq: index + 1,
      threadId: THREAD,
      runId: toRunId('run-1'),
      depth: 0,
      at: '2026-12-06T04:01:26.077Z',
    })),
  })

export const USER_TASK: Message = { role: 'user', content: [{ type: 'text', text: 'audit it' }] }

export function replayedMessages({
  step,
  provider,
}: {
  step: ModelStepResult
  provider: { id: string; modelId: string }
}): Message[] {
  const events = logOf([
    { type: 'user-said', text: 'audit it' },
    ...draftsFor({ result: step }),
    ...step.toolCalls.map(
      (call): EventDraft => ({
        type: 'tool-result',
        callId: call.callId,
        name: call.name,
        output: 'ok',
      }),
    ),
  ])
  const { messages } = messagesFromEvents()(
    { system: [], messages: [] },
    { events, threadId: THREAD, step: 1, provider },
  )
  return messages.map((assembled) => assembled.message)
}
