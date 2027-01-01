import {
  MAC_LINK_MEMORY_TTL_SECONDS,
  MAC_LINK_PRESENCE_TTL_SECONDS,
  MAC_LINK_RECENT_TTL_SECONDS,
  macLinkActiveKey,
  macLinkAffinityKey,
  macLinkDeviceKey,
  macLinkDeviceSeenKey,
  macLinkDevicesKey,
  macLinkPresenceKey,
  macLinkSeenKey,
} from '@dltech/atlas-protocol/mac-link'
import { z } from 'zod'

import type { MacRelayRedis } from './redis-port'

export type MacPresence = { instanceId: string; deviceId: string }

export type MacDevice = MacPresence & {
  connectedAt: number
  activeAt: number | undefined
  legacy: boolean
}

type DeviceOfUser = { userId: string; deviceId: string }

export type MacDeviceStore = {
  devices(userId: string): Promise<readonly MacDevice[]>
  device(args: DeviceOfUser): Promise<MacDevice | undefined>
  legacyDeviceId(userId: string): Promise<string | undefined>
  claim(
    args: MacPresence & { userId: string; connectedAt: number; takeover: boolean },
  ): Promise<void>
  release(args: MacPresence & { userId: string }): Promise<void>
  markActive(args: DeviceOfUser & { at: number }): Promise<void>
  pinned(args: { userId: string; sessionId: string }): Promise<string | undefined>
  pin(args: { userId: string; sessionId: string; deviceId: string }): Promise<void>
  seenRecently(args: { userId: string; deviceId: string | undefined }): Promise<boolean>
}

const presenceSchema = z.object({ instanceId: z.string(), deviceId: z.string() })

const recordSchema = z.object({ instanceId: z.string(), connectedAt: z.number() })

const parsedOf = <T>(schema: z.ZodType<T>, raw: string | null): T | undefined => {
  if (raw === null) return undefined
  try {
    return schema.safeParse(JSON.parse(raw)).data
  } catch {
    return undefined
  }
}

export const createMacDeviceStore = (args: {
  redis: MacRelayRedis
  logError: (message: string, error: unknown) => void
}): MacDeviceStore => {
  const { redis } = args

  const readingOr = async <T>(fallback: T, read: () => Promise<T>): Promise<T> => {
    try {
      return await read()
    } catch (error) {
      args.logError('redis mac-link read failed', error)
      return fallback
    }
  }

  const legacyOf = async (userId: string): Promise<MacPresence | undefined> =>
    parsedOf(presenceSchema, await redis.get(macLinkPresenceKey(userId)))

  const activeAtOf = async (of: DeviceOfUser): Promise<number | undefined> => {
    const raw = await redis.get(macLinkActiveKey(of))
    return raw === null ? undefined : Number(raw)
  }

  const recordOf = async (of: DeviceOfUser): Promise<MacDevice | undefined> => {
    const record = parsedOf(recordSchema, await redis.get(macLinkDeviceKey(of)))
    if (record === undefined) return undefined
    return { ...record, deviceId: of.deviceId, activeAt: await activeAtOf(of), legacy: false }
  }

  const heldByOldInstance = async (userId: string, presence: MacPresence): Promise<MacDevice> => ({
    ...presence,
    connectedAt: 0,
    activeAt: await activeAtOf({ userId, deviceId: presence.deviceId }),
    legacy: true,
  })

  const devicesOf = async (userId: string): Promise<readonly MacDevice[]> => {
    const ids = await redis.smembers(macLinkDevicesKey(userId))
    const records = await Promise.all(ids.map((deviceId) => recordOf({ userId, deviceId })))
    const live = records.filter((record) => record !== undefined)
    const legacy = await legacyOf(userId)
    if (legacy === undefined || live.some((record) => record.deviceId === legacy.deviceId))
      return live
    return [...live, await heldByOldInstance(userId, legacy)]
  }

  return {
    devices: (userId) => readingOr([], () => devicesOf(userId)),
    device: (of) =>
      readingOr(undefined, async () => {
        const record = await recordOf(of)
        if (record !== undefined) return record
        const legacy = await legacyOf(of.userId)
        if (legacy?.deviceId !== of.deviceId) return undefined
        return await heldByOldInstance(of.userId, legacy)
      }),
    legacyDeviceId: (userId) =>
      readingOr(undefined, async () => (await legacyOf(userId))?.deviceId),
    async claim({ userId, deviceId, instanceId, connectedAt, takeover }) {
      const of = { userId, deviceId }
      await redis.set(
        macLinkDeviceKey(of),
        JSON.stringify({ instanceId, connectedAt }),
        'EX',
        MAC_LINK_PRESENCE_TTL_SECONDS,
      )
      await redis.sadd(macLinkDevicesKey(userId), deviceId)
      await redis.expire(macLinkDevicesKey(userId), MAC_LINK_MEMORY_TTL_SECONDS)
      const seen = MAC_LINK_RECENT_TTL_SECONDS
      await redis.set(macLinkDeviceSeenKey(of), deviceId, 'EX', seen)
      await redis.set(macLinkSeenKey(userId), deviceId, 'EX', seen)
      const legacy = takeover ? undefined : await legacyOf(userId)
      if (legacy !== undefined && legacy.deviceId !== deviceId) return
      await redis.set(
        macLinkPresenceKey(userId),
        JSON.stringify({ instanceId, deviceId }),
        'EX',
        MAC_LINK_PRESENCE_TTL_SECONDS,
      )
    },
    async release({ userId, deviceId, instanceId }) {
      const of = { userId, deviceId }
      const record = parsedOf(recordSchema, await redis.get(macLinkDeviceKey(of)))
      if (record?.instanceId === instanceId) await redis.del(macLinkDeviceKey(of))
      const legacy = await legacyOf(userId)
      if (legacy?.instanceId !== instanceId || legacy.deviceId !== deviceId) return
      await redis.del(macLinkPresenceKey(userId))
    },
    async markActive({ userId, deviceId, at }) {
      await redis.set(
        macLinkActiveKey({ userId, deviceId }),
        String(at),
        'EX',
        MAC_LINK_MEMORY_TTL_SECONDS,
      )
    },
    pinned: (of) =>
      readingOr(undefined, async () => (await redis.get(macLinkAffinityKey(of))) ?? undefined),
    async pin({ userId, sessionId, deviceId }) {
      await redis.set(
        macLinkAffinityKey({ userId, sessionId }),
        deviceId,
        'EX',
        MAC_LINK_MEMORY_TTL_SECONDS,
      )
    },
    seenRecently: ({ userId, deviceId }) =>
      readingOr(false, async () => {
        const lastSeen = await redis.get(macLinkSeenKey(userId))
        if (deviceId === undefined) return lastSeen !== null
        if (lastSeen === deviceId) return true
        return (await redis.get(macLinkDeviceSeenKey({ userId, deviceId }))) !== null
      }),
  }
}
