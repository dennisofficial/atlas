import { isParkedOutcome, toThreadId, type ToolDefinition } from '@dltech/atlas-core'

const NEVER_ABORTED = new AbortController().signal

const MODEL_TEXT = Symbol.for('@dltech/atlas-sdk/model-text')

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

const tagged = <T>(output: T, modelText: string): T => {
  if (typeof output !== 'object' || output === null) return output
  try {
    Object.defineProperty(output, MODEL_TEXT, { value: modelText, enumerable: false })
  } catch {
    return output
  }
  return output
}

const modelTextOf = (output: unknown): string | undefined => {
  if (typeof output !== 'object' || output === null) return undefined
  const value: unknown = (output as Record<PropertyKey, unknown>)[MODEL_TEXT]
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

/** Run one workspace tool and return its structured output, tagged with the text the model sees. */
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
  if (outcome.ok) return tagged(outcome.output as T, outcome.modelText)
  if (isParkedOutcome(outcome)) throw new Error(outcome.reason)
  throw new Error(outcome.reason)
}
