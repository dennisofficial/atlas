import { FINAL_ANSWER_TOOL_NAME } from '../controls'
import { redactValue, type Redact } from '../redact'
import type { ChatMessage } from './chat-types'

export const redactedText = (args: {
  redact: Redact
  kind: 'text' | 'reasoning'
  text: string
}): string => {
  const redacted = args.redact(args.text, { kind: args.kind })
  return typeof redacted === 'string' ? redacted : args.text
}

/** Redact the structured result a message carries, as the `final_answer` tool output it is. */
export const redactedMetadataOf = (args: {
  metadata: ChatMessage['metadata']
  redact: Redact
}): ChatMessage['metadata'] => {
  const metadata = args.metadata
  if (metadata === undefined || metadata.output === undefined) return metadata
  return {
    ...metadata,
    output: redactValue({
      redact: args.redact,
      value: metadata.output,
      kind: 'tool-output',
      toolName: FINAL_ANSWER_TOOL_NAME,
    }),
  }
}
