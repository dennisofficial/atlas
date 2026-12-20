import { modelOutputOf } from '../prebuilt/invoke'

type ToolWithExecute = {
  execute?: (input: unknown, options: unknown) => Promise<unknown>
  toModelOutput?: (options: {
    toolCallId: string
    input: unknown
    output: unknown
  }) => { type: string; value?: unknown } | Promise<{ type: string; value?: unknown }>
}

/** Run one built-in tool and return the text its model-facing output carries. */
export const run = async (tool: unknown, input: unknown, signal?: AbortSignal): Promise<string> => {
  const definition = tool as ToolWithExecute
  if (definition.execute === undefined) throw new Error('tool has no execute')
  const output = await definition.execute(input, {
    toolCallId: 't',
    messages: [],
    context: undefined,
    abortSignal: signal,
  })
  const converted = await definition.toModelOutput?.({
    toolCallId: 't',
    input,
    output,
  })
  return converted?.type === 'text' && typeof converted.value === 'string'
    ? converted.value
    : modelOutputOf(output).value
}
