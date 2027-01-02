export const QUEUE_WAIT_MS = 50_000
export const CLEANUP_GRACE_MS = 2_000

export const QUEUE_BUSY =
  'Another browser action of this session was still running, so this one did not run. Try it again.'

export const abandonAfterAbort = <T>(args: {
  work: Promise<T>
  signal: AbortSignal
  graceMs: number
}): Promise<T> =>
  new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const handleAbort = (): void => {
      timer = setTimeout(
        () => reject(new Error('the action did not stop when it was cancelled')),
        args.graceMs,
      )
    }
    if (args.signal.aborted) handleAbort()
    else args.signal.addEventListener('abort', handleAbort, { once: true })
    void args.work.then(resolve, reject).finally(() => {
      clearTimeout(timer)
      args.signal.removeEventListener('abort', handleAbort)
    })
  })

const turnOf = (args: {
  previous: Promise<unknown>
  signal: AbortSignal
  waitMs: number
}): Promise<boolean> =>
  new Promise((resolve) => {
    const finish = (came: boolean): void => {
      clearTimeout(timer)
      args.signal.removeEventListener('abort', handleLeave)
      resolve(came)
    }
    const handleLeave = (): void => finish(false)
    const timer = setTimeout(handleLeave, args.waitMs)
    args.signal.addEventListener('abort', handleLeave, { once: true })
    if (args.signal.aborted) handleLeave()
    void args.previous.then(() => finish(true))
  })

export class SessionQueue {
  private readonly tails = new Map<string, Promise<unknown>>()

  constructor(private readonly args: { waitMs: number; graceMs: number }) {}

  run<T>(args: {
    sessionId: string
    signal: AbortSignal
    work: () => Promise<T>
    skipped: () => T
  }): Promise<T> {
    const { sessionId, signal, work, skipped } = args
    const { waitMs, graceMs } = this.args
    const previous = this.tails.get(sessionId) ?? Promise.resolve()
    const result = turnOf({ previous, signal, waitMs }).then((came) =>
      came ? abandonAfterAbort({ work: work(), signal, graceMs }) : skipped(),
    )
    const tail = Promise.all([previous, result.catch(() => undefined)])
    this.tails.set(sessionId, tail)
    void tail.then(() => {
      if (this.tails.get(sessionId) === tail) this.tails.delete(sessionId)
    })
    return result
  }
}
