import type { AgentRuntime, RuntimeLease } from './runtime'

export async function withOwnership<T>(args: {
  runtime: AgentRuntime | undefined
  threadId: string
  controller: AbortController
  run: (lease: RuntimeLease | undefined) => Promise<T>
}): Promise<T> {
  const { runtime, threadId, controller } = args
  if (!runtime) return args.run(undefined)
  const lease = await runtime.claim(threadId)
  let renewing: Promise<void> | undefined
  let lost: { cause: unknown } | undefined
  const timer = setInterval(
    () => {
      if (renewing || lost) return
      renewing = lease
        .renew()
        .catch((cause: unknown) => {
          lost = { cause }
          controller.abort(cause)
        })
        .finally(() => {
          renewing = undefined
        })
    },
    Math.floor(runtime.leaseMs / 3),
  )
  let result: T
  try {
    result = await args.run(lease)
  } finally {
    clearInterval(timer)
    await renewing
    await lease.release()
  }
  if (lost) throw lost.cause
  return result
}
