import type { DurableEventSinkOptions } from './durable-options'

/** The row the sink keeps its acknowledged source-log cursor in. */
export const CHECKPOINT_KEY = 'durable-sink'

/** The checkpoint the sink writes: the agent runtime's own row, else the explicit option. */
export const checkpointOf = (
  options: Pick<DurableEventSinkOptions, 'checkpoint' | 'agent' | 'streamId'>,
): { read(): Promise<number | undefined>; write(cursor: number): Promise<void> } | undefined => {
  if (options.checkpoint !== undefined) return options.checkpoint
  const runtime = options.agent.runtime?.checkpoint
  if (runtime === undefined) return undefined
  return {
    read: async () => {
      const held = await runtime.read(options.streamId, CHECKPOINT_KEY).catch(() => undefined)
      const value = held === undefined ? undefined : Number(held)
      return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined
    },
    write: (cursor) => runtime.write(options.streamId, CHECKPOINT_KEY, String(cursor)),
  }
}

/** The `seq` the sink resumes after: its checkpoint, else `0`, which resends and dedups. */
export const startCursorOf = async (
  options: Pick<DurableEventSinkOptions, 'checkpoint' | 'agent' | 'streamId'>,
): Promise<number | undefined> => {
  const resumed = await checkpointOf(options)
    ?.read()
    .catch(() => undefined)
  return typeof resumed === 'number' && Number.isSafeInteger(resumed) ? resumed : undefined
}
