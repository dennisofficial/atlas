import type { DurableEventSinkOptions } from './durable-options'

/** The prefix of the runtime row a sink keeps its acknowledged source-log cursor in. */
export const CHECKPOINT_PREFIX = 'durable-sink'

/**
 * The checkpoint key is scoped to the receiver, so two sinks on one thread never share an
 * acknowledgement. An explicit `sinkId` names a receiver that moves between URLs.
 */
export const checkpointKeyOf = (options: Pick<DurableEventSinkOptions, 'url' | 'sinkId'>): string =>
  `${CHECKPOINT_PREFIX}:${options.sinkId ?? options.url}`

/**
 * The runtime row the cursor lives on: the agent's own thread. A new stream on that thread
 * therefore resumes where the old one stopped. An agent that reports no thread id keeps the
 * cursor on its stream, which is the only row it can name.
 */
export const checkpointThreadOf = (
  options: Pick<DurableEventSinkOptions, 'agent' | 'streamId'>,
): string => options.agent.threadId ?? options.streamId

export type SinkCheckpoint = {
  read(): Promise<number | undefined>
  write(cursor: number): Promise<void>
}

/** The checkpoint the sink writes: the agent runtime's own row, else the explicit option. */
export const checkpointOf = (
  options: Pick<DurableEventSinkOptions, 'checkpoint' | 'agent' | 'streamId' | 'url' | 'sinkId'>,
): SinkCheckpoint | undefined => {
  if (options.checkpoint !== undefined) return options.checkpoint
  const runtime = options.agent.runtime?.checkpoint
  if (runtime === undefined) return undefined
  const key = checkpointKeyOf(options)
  const thread = checkpointThreadOf(options)
  return {
    read: async () => {
      const held = await runtime.read(thread, key).catch(() => undefined)
      const value = held === undefined ? undefined : Number(held)
      return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined
    },
    write: (cursor) => runtime.write(thread, key, String(cursor)),
  }
}

/** The `seq` the sink resumes after: its checkpoint, else `undefined`, which resends and dedups. */
export const startCursorOf = async (
  options: Pick<DurableEventSinkOptions, 'checkpoint' | 'agent' | 'streamId' | 'url' | 'sinkId'>,
): Promise<number | undefined> => {
  const resumed = await checkpointOf(options)
    ?.read()
    .catch(() => undefined)
  return typeof resumed === 'number' && Number.isSafeInteger(resumed) ? resumed : undefined
}
