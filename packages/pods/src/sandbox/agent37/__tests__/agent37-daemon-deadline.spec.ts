import { describe, expect, it } from 'bun:test'

import { withinDeadline } from '../../wake-deadline'
import { liveAgent37Client } from '../agent37-client'
import { repairAgent37IfWedged } from '../agent37-lifecycle'

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const answeringUnavailable = () => {
  let calls = 0
  const fetchImpl = (async () => {
    calls += 1
    return new Response(JSON.stringify({ error: 'service unavailable' }), { status: 503 })
  }) as unknown as typeof fetch
  return { fetchImpl, callsOf: () => calls }
}

const settledWithin = async (args: {
  work: Promise<unknown> | undefined
  ms: number
}): Promise<boolean> => {
  if (args.work === undefined) return false
  return await Promise.race([
    args.work.then(
      () => true,
      () => true,
    ),
    pause(args.ms).then(() => false),
  ])
}

describe('daemon work past its deadline', () => {
  it('stops the log retries at the daemon deadline and settles the losing work', async () => {
    const owner = new AbortController()
    const { fetchImpl, callsOf } = answeringUnavailable()
    const client = liveAgent37Client({
      apiKey: 'k',
      fetch: fetchImpl,
      retry: { attempts: 1, delayMs: 1 },
      retryUntil: owner.signal,
    })
    let daemonWork: Promise<boolean> | undefined
    try {
      const failure = await withinDeadline({
        work: (signal) => {
          daemonWork = repairAgent37IfWedged({ client, id: 'inst-1', signal })
          return daemonWork
        },
        ms: 30,
        onDeadline: () => new Error('daemon deadline'),
      }).catch((error: unknown) => error)

      expect((failure as Error).message).toBe('daemon deadline')
      const requests = callsOf()
      expect(requests).toBeGreaterThan(2)
      expect(await settledWithin({ work: daemonWork, ms: 500 })).toBe(true)
      await pause(100)
      expect(callsOf()).toBe(requests)
    } finally {
      owner.abort()
    }
  })
})
