import { AsyncLocalStorage } from 'node:async_hooks'

type SweepMemo = Map<string, Promise<unknown>>

const scope = new AsyncLocalStorage<SweepMemo>()

/** One sweep's lookups live in its own async context, so webhook and subscribe paths never reuse them. */
export function runInGithubSweep<T>(run: () => Promise<T>): Promise<T> {
  return scope.run(new Map(), run)
}

export function onceInGithubSweep<T>(key: string, run: () => Promise<T>): Promise<T> {
  const memo = scope.getStore()
  if (memo === undefined) return run()
  const cached = memo.get(key)
  if (cached !== undefined) return cached as Promise<T>
  const started = Promise.resolve()
    .then(run)
    .catch((failure: unknown) => {
      memo.delete(key)
      throw failure
    })
  memo.set(key, started)
  return started
}
