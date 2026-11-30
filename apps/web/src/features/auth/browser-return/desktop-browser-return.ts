import { browserReturns } from '@dltech/atlas-client/browser-return'
import { EReturnResult, type ReturnOutcome } from '@dltech/atlas-core'
import { z } from 'zod'

import { focusDesktopWindow } from '@/features/desktop/focus-window'

const PREFIX = '/desktop/browser-return'
export const DESKTOP_RETURN_POLL_MS = 1000

const outcomeSchema = z.object({
  result: z.enum(EReturnResult),
  reason: z.string().optional(),
})
const statusSchema = z.object({ pending: z.boolean(), outcome: outcomeSchema.optional() })

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const outcomeOf = (parsed: z.infer<typeof outcomeSchema>): ReturnOutcome =>
  parsed.reason === undefined
    ? { result: parsed.result }
    : { result: parsed.result, reason: parsed.reason }

const startedOn = async (args: { url: string }): Promise<string | undefined> => {
  try {
    const response = await fetch(`${PREFIX}/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: args.url }),
    })
    if (!response.ok) return undefined
    return z.object({ state: z.string().min(1) }).parse(await response.json()).state
  } catch {
    return undefined
  }
}

const outcomeAfter = async (args: {
  state: string
  pollMs: number
}): Promise<ReturnOutcome | undefined> => {
  for (;;) {
    await wait(args.pollMs)
    try {
      const response = await fetch(`${PREFIX}/status?state=${encodeURIComponent(args.state)}`, {
        cache: 'no-store',
      })
      if (!response.ok) return undefined
      const status = statusSchema.parse(await response.json())
      if (status.pending) continue
      return status.outcome === undefined ? undefined : outcomeOf(status.outcome)
    } catch {
      return undefined
    }
  }
}

export const returnThroughDesktopHost = async (args: {
  url: string
  host: object
  pollMs?: number
}): Promise<boolean> => {
  const state = await startedOn({ url: args.url })
  if (state === undefined) return false
  const outcome = await outcomeAfter({ state, pollMs: args.pollMs ?? DESKTOP_RETURN_POLL_MS })
  if (outcome === undefined) return true
  browserReturns.remember({ state, outcome })
  focusDesktopWindow(args.host)
  return true
}
