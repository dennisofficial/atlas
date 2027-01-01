import { randomUUID } from 'node:crypto'

import { FrameQueue } from './frame-queue'

export const WATCH_LEASE_TTL_MS = 15_000

export const WATCH_LEASE_RENEW_EVERY_MS = WATCH_LEASE_TTL_MS / 3

export type WatchLease = { watcherId: string; ttlMs: number }

export async function* leasedFrames<Frame>(args: {
  subscribe(listener: (frame: Frame) => void): Promise<() => Promise<void>>
  requestWatch(lease: WatchLease): Promise<void>
  capacity: number
  renewEveryMs: number
  isLast?: ((frame: Frame) => boolean) | undefined
  signals: readonly (AbortSignal | undefined)[]
}): AsyncGenerator<Frame> {
  const queue = new FrameQueue<Frame>(args.capacity)
  const lease: WatchLease = { watcherId: randomUUID(), ttlMs: WATCH_LEASE_TTL_MS }
  const signals = args.signals.filter((signal) => signal !== undefined)
  let ended = false
  let timer: ReturnType<typeof setInterval> | undefined
  let unsubscribe: () => Promise<void> = async () => undefined
  const stop = (): void => {
    if (ended) return
    ended = true
    for (const signal of signals) signal.removeEventListener('abort', stop)
    clearInterval(timer)
    queue.end()
  }
  const renew = (): void => {
    if (!ended) void args.requestWatch(lease)
  }
  for (const signal of signals) signal.addEventListener('abort', stop, { once: true })
  try {
    if (signals.some((signal) => signal.aborted)) return
    unsubscribe = await args.subscribe((frame) => {
      queue.push(frame)
      if (args.isLast?.(frame) === true) queue.end()
    })
    if (ended) return
    renew()
    timer = setInterval(renew, args.renewEveryMs)
    timer.unref()
    for (;;) {
      const frame = await queue.next()
      if (frame === undefined) return
      yield frame
    }
  } finally {
    stop()
    await unsubscribe()
  }
}
