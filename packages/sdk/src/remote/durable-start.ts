import type { DurableEventSinkOptions } from './durable-options'

/** The `seq` the sink starts after: an explicit one, else its checkpoint, else the server's. */
export const startCursorOf = async (
  options: DurableEventSinkOptions,
): Promise<number | undefined> => {
  if (options.startCursor !== undefined) return options.startCursor
  if (options.checkpoint === undefined && options.highWater === undefined) return undefined
  const resumed =
    (options.checkpoint === undefined
      ? undefined
      : await options.checkpoint.read().catch(() => undefined)) ??
    (options.highWater === undefined ? undefined : await options.highWater().catch(() => undefined))
  return typeof resumed === 'number' && Number.isSafeInteger(resumed) ? resumed : undefined
}
