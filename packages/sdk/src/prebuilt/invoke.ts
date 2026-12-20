import { isParkedOutcome, toThreadId, type ToolDefinition } from '@dltech/atlas-core'

const NEVER_ABORTED = new AbortController().signal

/**
 * A signal that is already aborted when the caller's is, or aborts when it does. The tools add
 * their abort listener after a small amount of work, so an abort that lands in that window would
 * otherwise be missed.
 */
export const linkedSignal = (signal?: AbortSignal | undefined): AbortSignal => {
  if (signal === undefined) return NEVER_ABORTED
  if (signal.aborted) return signal
  const controller = new AbortController()
  signal.addEventListener('abort', () => controller.abort(), { once: true })
  return controller.signal
}

const isCarrier = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const carried = <T>(output: T, modelText: string): T => {
  if (!isCarrier(output)) return output
  return { ...output, modelText }
}

const modelTextOf = (output: unknown): string | undefined => {
  if (!isCarrier(output)) return undefined
  const value = output['modelText']
  return typeof value === 'string' ? value : undefined
}

/** What the model reads for a tool result: the text its definition wrote, else the output as JSON. */
export const modelOutputOf = (output: unknown): { type: 'text'; value: string } => {
  const text = modelTextOf(output)
  if (text !== undefined) return { type: 'text', value: text }
  try {
    return { type: 'text', value: JSON.stringify(output) ?? String(output) }
  } catch {
    return { type: 'text', value: String(output) }
  }
}

/**
 * Run one workspace tool and return its structured output, carrying the text the model sees as a
 * plain `modelText` field, so a JSON round trip keeps it.
 */
export const invokeTool = async <T>(args: {
  readonly definition: ToolDefinition
  readonly input: unknown
  readonly root: string
  readonly signal?: AbortSignal | undefined
}): Promise<T> => {
  const signal = args.signal ?? NEVER_ABORTED
  if (signal.aborted) throw new Error('the turn was interrupted before the tool ran')
  const outcome = await args.definition.invoke({
    input: args.input,
    signal: linkedSignal(signal),
    idempotencyKey: `sdk-${args.definition.name}`,
    projectDirectory: args.root,
    threadId: toThreadId('sdk'),
  })
  if (outcome.ok) return carried(outcome.output as T, outcome.modelText)
  if (isParkedOutcome(outcome)) throw new Error(outcome.reason)
  throw new Error(outcome.reason)
}
