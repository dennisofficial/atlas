import type { DurableEventSinkOptions } from './durable-options'

/** The `seq` the sink resumes after: its checkpoint, else the server's durable high-water. */
export const startCursorOf = async (
  options: Pick<DurableEventSinkOptions, 'checkpoint' | 'highWater'>,
): Promise<number | undefined> => {
  const resumed =
    (options.checkpoint === undefined
      ? undefined
      : await options.checkpoint.read().catch(() => undefined)) ??
    (options.highWater === undefined ? undefined : await options.highWater().catch(() => undefined))
  return typeof resumed === 'number' && Number.isSafeInteger(resumed) ? resumed : undefined
}
