import type { UIMessage, UIMessageChunk } from 'ai'

import type { RecordEvent } from '@dltech/atlas-core'

import { EAgentStatus } from '../../lifecycle'
import type { RemoteEvent, RemoteStoredEvent } from '../../remote/types'
import { projectChat } from '../chat-projection'
import type { ChatMessage } from '../chat-types'
import { projectorOf } from '../projector'
import type { UiStreamOptions } from '../ui-chunks'
import { messagesOf, storedRow } from './resume-fixture'

export const STEPPED = { messagePer: 'step' } satisfies UiStreamOptions

export const OPTIONS = {
  ...STEPPED,
  includeToolInputs: true,
  includeToolResults: true,
} satisfies UiStreamOptions

export const chunksOf = (args: {
  rows: readonly RemoteStoredEvent[]
  options: UiStreamOptions
}): UIMessageChunk[] => {
  const projector = projectorOf({ options: args.options, metadataErrors: true })
  const chunks: UIMessageChunk[] = []
  for (const row of args.rows)
    chunks.push(...projector.push(row.event, row.cursor).map((entry) => entry.chunk))
  return chunks
}

export const storedMessages = async (args: {
  rows: readonly RemoteStoredEvent[]
  options: UiStreamOptions
}): Promise<ChatMessage[]> => {
  const { messages } = projectChat({
    rows: args.rows.map((row) => row.event) as unknown as RecordEvent[],
    status: { status: EAgentStatus.Completed, pendingInputs: 0 },
    options: args.options,
  })
  return messages.filter((message) => message.role === 'assistant')
}

export const replayedMessages = (args: {
  rows: readonly RemoteStoredEvent[]
  options: UiStreamOptions
}): Promise<UIMessage[]> => messagesOf(chunksOf(args).map((chunk) => ({ id: 't', chunk })))

export const plain = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value ?? null)) as unknown

export const tersely = (messages: readonly UIMessage[]): unknown =>
  plain(
    messages.map((message) => ({
      id: message.id,
      metadata: message.metadata,
      parts: message.parts.map((part) =>
        part.type === 'dynamic-tool'
          ? { type: part.type, toolCallId: part.toolCallId, state: part.state }
          : part,
      ),
    })),
  )

export const turnEnded = (seq: number, outcome: string, runId = 'r1'): RemoteStoredEvent =>
  storedRow(seq, { type: 'turn-ended', turnId: `turn-${String(seq)}`, outcome, by: 'agent' }, runId)

export const stepMarker = (args: {
  cursor: number
  kind: 'step-start' | 'step-end'
  step: number
  runId?: string | undefined
  attempt?: number | undefined
}): RemoteStoredEvent => ({
  cursor: args.cursor,
  event: {
    type: args.kind,
    key: { runId: args.runId ?? 'r1', step: args.step, attempt: args.attempt ?? 0 },
  } as unknown as RemoteEvent,
})

export const stepChunk = (args: {
  cursor: number
  step: number
  chunk: Record<string, unknown>
  runId?: string | undefined
  attempt?: number | undefined
}): RemoteStoredEvent => ({
  cursor: args.cursor,
  event: {
    type: 'chunk',
    key: { runId: args.runId ?? 'r1', step: args.step, attempt: args.attempt ?? 0 },
    chunk: args.chunk,
  } as unknown as RemoteEvent,
})

export const textOf = (
  messages: readonly { parts: readonly { type: string; text?: string | undefined }[] }[],
): string[][] =>
  messages.map((message) =>
    message.parts.flatMap((part) => (part.type === 'text' ? [part.text ?? ''] : [])),
  )

/** The rows a live stream and a page replay both read: the durable log plus the best-effort tail. */
export const textStream = (args: {
  cursor: number
  step: number
  id: string
  text: string
  runId?: string | undefined
  attempt?: number | undefined
}): RemoteStoredEvent[] => [
  stepChunk({
    cursor: args.cursor,
    step: args.step,
    chunk: { type: 'text-start', id: args.id },
    ...(args.runId === undefined ? {} : { runId: args.runId }),
    ...(args.attempt === undefined ? {} : { attempt: args.attempt }),
  }),
  stepChunk({
    cursor: args.cursor + 1,
    step: args.step,
    chunk: { type: 'text-delta', id: args.id, text: args.text },
    ...(args.runId === undefined ? {} : { runId: args.runId }),
    ...(args.attempt === undefined ? {} : { attempt: args.attempt }),
  }),
  stepChunk({
    cursor: args.cursor + 2,
    step: args.step,
    chunk: { type: 'text-end', id: args.id },
    ...(args.runId === undefined ? {} : { runId: args.runId }),
    ...(args.attempt === undefined ? {} : { attempt: args.attempt }),
  }),
]

/** The best-effort rows of a log: the ones a page may miss, and that the durable rows must cover. */
export const droppableOf = (rows: readonly RemoteStoredEvent[]): readonly RemoteStoredEvent[] =>
  rows.filter((row) => row.event.seq === undefined)
