import {
  MAC_LINK_MEMORY_TTL_SECONDS,
  MAC_LINK_PRESENCE_TTL_SECONDS,
  MAC_LINK_RECENT_TTL_SECONDS,
  macLinkActiveKey,
  macLinkDeviceKey,
  macLinkDeviceSeenKey,
  macLinkDevicesKey,
  macLinkEpochKey,
  macLinkPresenceKey,
  macLinkSeenKey,
} from '@dltech/atlas-protocol/mac-link'
import { z } from 'zod'

import type { MacRelayRedis } from './redis-port'
import { CLAIM_DEVICE_SCRIPT, RELEASE_DEVICE_SCRIPT, RENEW_DEVICE_SCRIPT } from './redis-scripts'
import { parsedJson } from './stored-json'

export type MacPresence = { instanceId: string; deviceId: string }

export type MacDevice = MacPresence & {
  connectedAt: number
  activeAt: number | undefined
  legacy: boolean
}

type DeviceOfUser = { userId: string; deviceId: string }

type Connection = MacPresence & { userId: string; connectedAt: number }

export type MacDeviceStore = {
  devices(userId: string): Promise<readonly MacDevice[]>
  device(args: DeviceOfUser): Promise<MacDevice | undefined>
  legacyDeviceId(userId: string): Promise<string | undefined>
  claim(args: Connection): Promise<number>
  renew(args: Connection & { epoch: number }): Promise<boolean>
  release(args: MacPresence & { userId: string; epoch: number }): Promise<void>
  markActive(args: DeviceOfUser & { at: number }): Promise<void>
  seenRecently(args: { userId: string; deviceId: string | undefined }): Promise<boolean>
}

const presenceSchema = z.object({ instanceId: z.string(), deviceId: z.string() })

const recordSchema = z.object({ instanceId: z.string(), connectedAt: z.number() })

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
    parsedJson(presenceSchema, await redis.get(macLinkPresenceKey(userId)))

  const activeAtOf = async (of: DeviceOfUser): Promise<number | undefined> => {
    const raw = await redis.get(macLinkActiveKey(of))
    return raw === null ? undefined : Number(raw)
  }

  const recordOf = async (of: DeviceOfUser): Promise<MacDevice | undefined> => {
    const record = parsedJson(recordSchema, await redis.get(macLinkDeviceKey(of)))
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

  const writeOwner = (
    script: string,
    { userId, deviceId, instanceId, connectedAt }: Connection,
    ...rest: number[]
  ): Promise<unknown> => {
    const of = { userId, deviceId }
    const keys = [
      macLinkEpochKey(of),
      macLinkDeviceKey(of),
      macLinkDevicesKey(userId),
      macLinkDeviceSeenKey(of),
      macLinkSeenKey(userId),
      macLinkPresenceKey(userId),
    ]
    return redis.eval(
      script,
      keys.length,
      ...keys,
      instanceId,
      deviceId,
      connectedAt,
      MAC_LINK_PRESENCE_TTL_SECONDS,
      MAC_LINK_RECENT_TTL_SECONDS,
      MAC_LINK_MEMORY_TTL_SECONDS,
      ...rest,
    )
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
    claim: async (connection) => Number(await writeOwner(CLAIM_DEVICE_SCRIPT, connection)),
    renew: async ({ epoch, ...connection }) =>
      Number(await writeOwner(RENEW_DEVICE_SCRIPT, connection, epoch)) === 1,
    async release({ userId, deviceId, instanceId, epoch }) {
      await redis.eval(
        RELEASE_DEVICE_SCRIPT,
        2,
        macLinkDeviceKey({ userId, deviceId }),
        macLinkPresenceKey(userId),
        instanceId,
        deviceId,
        epoch,
      )
    },
    async markActive({ userId, deviceId, at }) {
      await redis.set(
        macLinkActiveKey({ userId, deviceId }),
        String(at),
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
