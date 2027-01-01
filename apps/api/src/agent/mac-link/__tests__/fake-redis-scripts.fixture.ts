import {
  CLAIM_DEVICE_SCRIPT,
  RELEASE_DEVICE_SCRIPT,
  RENEW_DEVICE_SCRIPT,
  SWAP_AFFINITY_SCRIPT,
} from '../redis-scripts'

export type FakeKeys = {
  read: (key: string) => string | null
  write: (key: string, value: string, ttlSeconds: number) => void
  remove: (key: string) => void
  addMember: (key: string, member: string) => void
}

const jsonOf = (raw: string | null): Record<string, unknown> | undefined => {
  try {
    const value: unknown = JSON.parse(raw ?? '')
    return typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : undefined
  } catch {
    return undefined
  }
}

const writeOwner = ({
  redis,
  keys,
  argv,
  epoch,
}: {
  redis: FakeKeys
  keys: readonly string[]
  argv: readonly string[]
  epoch: number
}): string => {
  const [, record, devices, deviceSeen, seen] = keys as [string, string, string, string, string]
  const [instanceId, deviceId, connectedAt, presenceTtl, recentTtl] = argv as [
    string,
    string,
    string,
    string,
    string,
  ]
  redis.write(
    record,
    JSON.stringify({ instanceId, connectedAt: Number(connectedAt), epoch }),
    Number(presenceTtl),
  )
  redis.addMember(devices, deviceId)
  redis.write(deviceSeen, deviceId, Number(recentTtl))
  redis.write(seen, deviceId, Number(recentTtl))
  return JSON.stringify({ instanceId, deviceId, epoch })
}

export const runFakeScript = ({
  redis,
  script,
  keys,
  argv,
}: {
  redis: FakeKeys
  script: string
  keys: readonly string[]
  argv: readonly string[]
}): number => {
  const first = keys[0] as string
  if (script === CLAIM_DEVICE_SCRIPT) {
    const epoch = Number(redis.read(first) ?? '0') + 1
    redis.write(first, String(epoch), Number(argv[5]))
    const presence = writeOwner({ redis, keys, argv, epoch })
    redis.write(keys[5] as string, presence, Number(argv[3]))
    return epoch
  }
  if (script === RENEW_DEVICE_SCRIPT) {
    const epoch = Number(argv[6])
    if (Number(redis.read(first) ?? '0') > epoch) return 0
    redis.write(first, String(epoch), Number(argv[5]))
    const presence = writeOwner({ redis, keys, argv, epoch })
    const named = jsonOf(redis.read(keys[5] as string))
    if (named === undefined || named.deviceId === argv[1])
      redis.write(keys[5] as string, presence, Number(argv[3]))
    return 1
  }
  if (script === RELEASE_DEVICE_SCRIPT) {
    const owned = (key: string) => {
      const value = jsonOf(redis.read(key))
      return value?.instanceId === argv[0] && value?.epoch === Number(argv[2]) ? value : undefined
    }
    if (owned(first) !== undefined) redis.remove(first)
    if (owned(keys[1] as string)?.deviceId === argv[1]) redis.remove(keys[1] as string)
    return 1
  }
  if (script === SWAP_AFFINITY_SCRIPT) {
    if ((redis.read(first) ?? '') !== argv[0]) return 0
    redis.write(first, argv[1] as string, Number(argv[2]))
    return 1
  }
  throw new Error('the fake redis does not know this script')
}
