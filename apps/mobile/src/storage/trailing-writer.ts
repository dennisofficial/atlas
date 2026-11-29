export type WriterTimers = {
  start: (args: { run: () => void; delayMs: number }) => unknown
  stop: (handle: unknown) => void
}

export const realTimers: WriterTimers = {
  start: ({ run, delayMs }) => setTimeout(run, delayMs),
  stop: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}

export type TrailingWriter<T> = {
  push: (value: T) => void
  flush: () => void
  cancel: () => void
}

export const trailingWriterOf = <T>({
  delayMs,
  write,
  timers = realTimers,
}: {
  delayMs: number
  write: (value: T) => void
  timers?: WriterTimers
}): TrailingWriter<T> => {
  let pending: { value: T } | undefined
  let handle: unknown

  const cancel = () => {
    pending = undefined
    stopTimer()
  }

  const stopTimer = () => {
    if (handle === undefined) return
    timers.stop(handle)
    handle = undefined
  }

  const flush = () => {
    stopTimer()
    if (pending === undefined) return
    const { value } = pending
    pending = undefined
    write(value)
  }

  const push = (value: T) => {
    pending = { value }
    if (handle !== undefined) return
    handle = timers.start({
      delayMs,
      run: () => {
        handle = undefined
        flush()
      },
    })
  }

  return { push, flush, cancel }
}
