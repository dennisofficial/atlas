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

/** Run one workspace tool and return the text the model sees, or throw its refusal. */
export const invokeTool = async (args: {
  readonly definition: ToolDefinition
  readonly input: unknown
  readonly root: string
  readonly signal?: AbortSignal | undefined
}): Promise<string> => {
  const signal = args.signal ?? NEVER_ABORTED
  if (signal.aborted) throw new Error('the turn was interrupted before the tool ran')
  const outcome = await args.definition.invoke({
    input: args.input,
    signal: linkedSignal(signal),
    idempotencyKey: `sdk-${args.definition.name}`,
    projectDirectory: args.root,
    threadId: toThreadId('sdk'),
  })
  if (outcome.ok) return outcome.modelText
  if (isParkedOutcome(outcome)) throw new Error(outcome.reason)
  throw new Error(outcome.reason)
}
