import { randomUUID } from 'node:crypto'

import { CommandOutputRelay, systemTimers, type CommandOutputBusPort } from '@dltech/atlas-host'
import type { LogPort } from '@dltech/atlas-observability'
import {
  COMMAND_OUTPUT_WATCH_CHANNEL,
  commandOutputChannel,
  commandOutputFrameSchema,
  commandOutputWatchSchema,
  type CommandOutputFrame,
  type CommandOutputInput,
  type CommandOutputWatch,
} from '@dltech/atlas-protocol'

import { createWatchBus, type WatchUnsubscribe } from './watch-bus'

export type CommandOutputBus = CommandOutputBusPort & {
  requestWatch(request: CommandOutputWatch): Promise<void>
  subscribe(args: {
    call: CommandOutputInput
    listener: (frame: CommandOutputFrame) => void
  }): Promise<WatchUnsubscribe>
  close(): Promise<void>
}

export const commandOutputRelayOf = (bus: CommandOutputBusPort): CommandOutputRelay =>
  new CommandOutputRelay({
    bus,
    timers: { now: () => Date.now(), ...systemTimers },
    newSource: randomUUID,
  })

export const createCommandOutputBus = (args: {
  url: string
  log?: LogPort | undefined
}): CommandOutputBus => {
  const bus = createWatchBus({
    ...args,
    subject: 'command output',
    watchChannel: COMMAND_OUTPUT_WATCH_CHANNEL,
    watchSchema: commandOutputWatchSchema,
    frameSchema: commandOutputFrameSchema,
  })
  return {
    requestWatch: bus.requestWatch,
    onWatch: bus.onWatch,
    publish: ({ call, frame }) => bus.publish({ channel: commandOutputChannel(call), frame }),
    subscribe: ({ call, listener }) =>
      bus.subscribe({ channel: commandOutputChannel(call), listener }),
    close: bus.close,
  }
}
