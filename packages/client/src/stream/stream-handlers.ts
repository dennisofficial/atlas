import { STREAM_STALL_MS, type StreamServerMessage } from '@dltech/atlas-protocol'

import type { StreamScheduler, StreamSubscriptionHandlers } from './stream-ports'

export type HandlerHolder = { epoch: number; watchdog: unknown }

export type StreamHandlerArgs = {
  holder: HandlerHolder
  scheduler: StreamScheduler
  clearWatchdog: (holder: HandlerHolder) => void
  renews?: ((frame: StreamServerMessage) => boolean) | undefined
  onStall: () => void
  onFrame: (frame: StreamServerMessage) => void
  onFailure: (status: number | undefined) => void
  onEnd: () => void
}

export const clearWatchdog = (args: {
  scheduler: StreamScheduler
  holder: HandlerHolder
}): void => {
  if (args.holder.watchdog === undefined) return
  args.scheduler.clearTimeout(args.holder.watchdog)
  args.holder.watchdog = undefined
}

export const createStreamHandlers = (args: StreamHandlerArgs): StreamSubscriptionHandlers => {
  const epoch = args.holder.epoch
  const current = (): boolean => epoch === args.holder.epoch
  const watchdog = (): void => {
    if (!current()) return
    args.clearWatchdog(args.holder)
    args.holder.watchdog = args.scheduler.setTimeout(() => {
      if (!current()) return
      args.holder.watchdog = undefined
      args.onStall()
    }, STREAM_STALL_MS)
  }
  watchdog()
  return {
    handleFrame: (frame) => {
      if (!current()) return
      if (args.renews?.(frame) ?? true) watchdog()
      args.onFrame(frame)
    },
    handleFailure: (status) => {
      if (current()) args.onFailure(status)
    },
    handleEnd: () => {
      if (current()) args.onEnd()
    },
  }
}
