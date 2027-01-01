import { MAC_LINK_MEMORY_TTL_SECONDS, macLinkAffinityKey } from '@dltech/atlas-protocol/mac-link'
import { z } from 'zod'

import type { MacBinding, MacBindArgs } from './port'
import type { MacRelayRedis } from './redis-port'
import { SWAP_AFFINITY_SCRIPT } from './redis-scripts'
import { parsedJson } from './stored-json'

type SessionOfUser = { userId: string; sessionId: string }

export type MacAffinityStore = {
  binding(args: SessionOfUser): Promise<MacBinding | undefined>
  bind(args: MacBindArgs): Promise<boolean>
  pin(args: SessionOfUser & { deviceId: string }): Promise<void>
}

const storedSchema = z.object({ deviceId: z.string(), stamp: z.string() })

const storedValueOf = (deviceId: string): string =>
  JSON.stringify({ deviceId, stamp: crypto.randomUUID() })

export const createMacAffinityStore = (args: {
  redis: MacRelayRedis
  logError: (message: string, error: unknown) => void
}): MacAffinityStore => {
  const { redis } = args

  const binding = async (of: SessionOfUser): Promise<MacBinding | undefined> => {
    const raw = await redis.get(macLinkAffinityKey(of))
    if (raw === null) return undefined
    const stored = parsedJson(storedSchema, raw)
    if (stored === undefined) throw new Error('unreadable mac session affinity')
    return { deviceId: stored.deviceId, raw }
  }

  const swap = async ({
    userId,
    sessionId,
    expected,
    next,
  }: SessionOfUser & { expected: string; next: string }): Promise<boolean> => {
    const swapped = await redis.eval(
      SWAP_AFFINITY_SCRIPT,
      1,
      macLinkAffinityKey({ userId, sessionId }),
      expected,
      next,
      MAC_LINK_MEMORY_TTL_SECONDS,
    )
    return Number(swapped) === 1
  }

  return {
    binding,
    async bind({ userId, sessionId, deviceId, seen }) {
      const of = { userId, sessionId }
      const unchanged = seen?.deviceId === deviceId ? seen : undefined
      const next = unchanged?.raw ?? storedValueOf(deviceId)
      try {
        if (await swap({ ...of, expected: seen?.raw ?? '', next })) return true
      } catch (error) {
        if (unchanged === undefined) throw error
        args.logError('redis mac-link affinity renewal failed', error)
        return true
      }
      return (await binding(of))?.deviceId === deviceId
    },
    async pin({ userId, sessionId, deviceId }) {
      await redis.set(
        macLinkAffinityKey({ userId, sessionId }),
        storedValueOf(deviceId),
        'EX',
        MAC_LINK_MEMORY_TTL_SECONDS,
      )
    },
  }
}
