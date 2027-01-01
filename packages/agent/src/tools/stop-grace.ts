import type { ToolOutcome } from '@dltech/atlas-core'

export const STOP_GRACE_MS = 5_000

const HANDOFF_REASON = 'handoff'

const abandonedOutcomeOf = (name: string): ToolOutcome => ({
  ok: false,
  reason: `the ${name} tool did not answer the stop, so the turn ended without its result. It may still have finished.`,
})

export const settledOrStopped = async (args: {
  name: string
  invoked: Promise<ToolOutcome>
  signal: AbortSignal
  graceMs: number
}): Promise<ToolOutcome> => {
  const { signal } = args
  let timer: ReturnType<typeof setTimeout> | undefined
  let release = (): void => undefined
  const abandoned = new Promise<ToolOutcome>((resolve) => {
    const handleAbort = (): void => {
      if (signal.reason === HANDOFF_REASON) return
      timer = setTimeout(() => resolve(abandonedOutcomeOf(args.name)), args.graceMs)
    }
    if (signal.aborted) return handleAbort()
    signal.addEventListener('abort', handleAbort, { once: true })
    release = () => signal.removeEventListener('abort', handleAbort)
  })
  try {
    return await Promise.race([args.invoked, abandoned])
  } finally {
    release()
    clearTimeout(timer)
  }
}
