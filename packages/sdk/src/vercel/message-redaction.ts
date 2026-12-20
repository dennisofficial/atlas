import type { ChatMessage, ChatPart } from './chat-types'
import { redactValue, type Redact } from '../redact'
import { redactedMetadataOf, redactedText } from './ui-chunks'

type ToolPart = Extract<ChatPart, { type: 'dynamic-tool' }>

const redactToolPart = (args: { part: ToolPart; redact: Redact }): ToolPart => {
  const part = args.part
  const toolName = part.toolName
  const shownName = redactedText({ redact: args.redact, kind: 'text', text: toolName })
  const input = redactValue({
    redact: args.redact,
    value: part.input,
    kind: 'tool-input',
    toolName,
  })
  if (part.state === 'output-available')
    return {
      ...part,
      toolName: shownName,
      input,
      output: redactValue({
        redact: args.redact,
        value: part.output,
        kind: 'tool-output',
        toolName,
      }),
    }
  if (part.state === 'output-error')
    return {
      ...part,
      toolName: shownName,
      input,
      errorText: redactedText({ redact: args.redact, kind: 'text', text: part.errorText }),
    }
  if (part.state === 'approval-requested' && part.approval.requestReason !== undefined)
    return {
      ...part,
      toolName: shownName,
      input,
      approval: {
        ...part.approval,
        requestReason: redactedText({
          redact: args.redact,
          kind: 'text',
          text: part.approval.requestReason,
        }),
      },
    }
  return { ...part, toolName: shownName, input }
}

const redactPart = (args: { part: ChatPart; redact: Redact }): ChatPart => {
  const part = args.part
  if (part.type === 'text')
    return { ...part, text: redactedText({ redact: args.redact, kind: 'text', text: part.text }) }
  if (part.type === 'reasoning')
    return {
      ...part,
      text: redactedText({ redact: args.redact, kind: 'reasoning', text: part.text }),
    }
  if (part.type === 'dynamic-tool') return redactToolPart({ part, redact: args.redact })
  return redactValue({ redact: args.redact, value: part, kind: 'text' }) as ChatPart
}

/** Redact every text, reasoning, tool input and tool output of a projected message. */
export const redactMessages = (args: {
  messages: readonly ChatMessage[]
  redact: Redact
}): ChatMessage[] =>
  args.messages.map((message) => {
    const metadata = redactedMetadataOf({ metadata: message.metadata, redact: args.redact })
    return {
      ...message,
      parts: message.parts.map((part) => redactPart({ part, redact: args.redact })),
      ...(metadata === undefined ? {} : { metadata }),
    }
  })
