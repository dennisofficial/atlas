import type { GithubPrStreamFrame } from '@dltech/atlas-core'

export type PrFrameSink<Frame = GithubPrStreamFrame> = {
  push: (frame: Frame) => void
  close: () => void
}

export enum EPrStreamEnd {
  SignalAborted = 'signal-aborted',
  SinkClosed = 'sink-closed',
  ConsumerReturned = 'consumer-returned',
  Threw = 'threw',
}

export type PrStreamEnding = {
  reason: EPrStreamEnd
  lifetimeMs: number
  frames: number
}

export async function* prStreamFrames<Frame = GithubPrStreamFrame>(args: {
  signal: AbortSignal | undefined
  attach: (sink: PrFrameSink<Frame>) => () => void
  onEnded?: (ending: PrStreamEnding) => void
  now?: () => number
}): AsyncGenerator<Frame> {
  const now = args.now ?? Date.now
  const startedAt = now()
  const queue: Frame[] = []
  let closed = false
  let endedBy: EPrStreamEnd | undefined
  let frames = 0
  let wake: (() => void) | null = null
  const notify = (): void => {
    const pending = wake
    wake = null
    pending?.()
  }
  const closeFor = (reason: EPrStreamEnd): void => {
    endedBy ??= reason
    closed = true
    notify()
  }
  const handleAbort = (): void => closeFor(EPrStreamEnd.SignalAborted)
  const detach = args.attach({
    push: (frame) => {
      if (closed) return
      queue.push(frame)
      notify()
    },
    close: () => closeFor(EPrStreamEnd.SinkClosed),
  })
  args.signal?.addEventListener('abort', handleAbort, { once: true })
  if (args.signal?.aborted === true) handleAbort()
  try {
    while (true) {
      const next = queue.shift()
      if (next !== undefined) {
        frames += 1
        yield next
        continue
      }
      if (closed) return
      await new Promise<void>((resolve) => {
        wake = resolve
      })
    }
  } catch (failure) {
    endedBy ??= EPrStreamEnd.Threw
    throw failure
  } finally {
    args.signal?.removeEventListener('abort', handleAbort)
    detach()
    args.onEnded?.({
      reason: endedBy ?? EPrStreamEnd.ConsumerReturned,
      lifetimeMs: now() - startedAt,
      frames,
    })
  }
}
