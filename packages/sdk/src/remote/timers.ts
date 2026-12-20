export const unrefed = <T>(handle: T): T => {
  if (handle === null || typeof handle !== 'object') return handle
  const unref = (handle as { unref?: unknown }).unref
  if (typeof unref === 'function') (unref as () => void).call(handle)
  return handle
}

export const unrefedTimer = (callback: () => void, ms: number): unknown =>
  unrefed(setTimeout(callback, ms))

export type Sleep = {
  wait(ms: number): Promise<void>
  cancel(): void
}

export const sleepOf = (args: {
  setTimer: (callback: () => void, ms: number) => unknown
  clearTimer: (handle: unknown) => void
  stopped: Promise<void>
  wait?: ((ms: number) => Promise<void>) | undefined
}): Sleep => {
  let cancel: (() => void) | null = null

  return {
    async wait(ms) {
      if (args.wait !== undefined) {
        await Promise.race([args.wait(ms), args.stopped])
        return
      }
      await new Promise<void>((resolve) => {
        let handle: unknown = null
        const settle = (): void => {
          if (handle !== null) args.clearTimer(handle)
          handle = null
          cancel = null
          resolve()
        }
        cancel = settle
        handle = args.setTimer(settle, ms)
        void args.stopped.then(settle)
      })
    },
    cancel() {
      cancel?.()
    },
  }
}
