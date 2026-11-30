export const untilAborted = (args: { work: Promise<void>; signal: AbortSignal }): Promise<void> => {
  if (args.signal.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    const handleAbort = (): void => resolve()
    args.signal.addEventListener('abort', handleAbort, { once: true })
    const handleSettled = (): void => {
      args.signal.removeEventListener('abort', handleAbort)
      resolve()
    }
    args.work.then(handleSettled, handleSettled)
  })
}
