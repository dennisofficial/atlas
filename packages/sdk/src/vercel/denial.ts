import type { TextStreamPart, ToolSet } from 'ai'

export const approvalStream = <TOOLS extends ToolSet>() =>
  new TransformStream<TextStreamPart<TOOLS>, TextStreamPart<TOOLS>>({
    transform(part, controller) {
      if (part.type === 'tool-call' && part.providerMetadata?.['atlas']?.['replay'] === true) return
      if (
        part.type === 'tool-error' &&
        part.providerMetadata?.['atlas']?.['approvalDenied'] === true
      ) {
        controller.enqueue({
          type: 'tool-output-denied',
          toolCallId: part.toolCallId,
          toolName: part.toolName,
        } as TextStreamPart<TOOLS>)
        return
      }
      controller.enqueue(part)
    },
  })
