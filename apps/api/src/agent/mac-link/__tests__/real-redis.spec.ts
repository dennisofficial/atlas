import { afterEach, describe, expect, test } from 'bun:test'
import {
  macLinkDeviceKey,
  macLinkEpochKey,
  macLinkPresenceKey,
} from '@dltech/atlas-protocol/mac-link'
import { Redis } from 'ioredis'

import { createMacLinkRelay, type MacLinkRelay } from '../relay'
import { fakeRedisHub } from './fake-redis-hub.fixture'
import { browse, linkRig, ranOn, until } from './link-rig.fixture'

const url = process.env.ATLAS_TEST_REDIS_URL ?? 'redis://127.0.0.1:55442'

const SESSION = 's1'

const closers: (() => Promise<unknown>)[] = []

afterEach(async () => {
  for (const close of closers.splice(0)) await close()
})

const reader = () => {
  const client = new Redis(url)
  closers.push(() => client.quit())
  return client
}

const setup = () => {
  const userId = `mac-link-${crypto.randomUUID()}`
  const rig = linkRig({ redisUrl: url, userId })
  closers.push(() => rig.close())
  const holderA = rig.instance('a')
  const holderB = rig.instance('b')
  const caller = rig.instance('caller')
  const run = () => browse({ host: caller, userId, sessionId: SESSION })
  return { userId, rig, holderA, holderB, run }
}

const parsed = (raw: string | null): unknown => (raw === null ? null : JSON.parse(raw))

const ownershipTrace = async ({
  relay,
  userId,
  read,
  lose,
}: {
  relay: MacLinkRelay
  userId: string
  read: (key: string) => Promise<string | null>
  lose: (key: string) => Promise<unknown>
}): Promise<unknown[]> => {
  const device = { userId, deviceId: 'laptop' }
  const session = { userId, sessionId: SESSION }
  const owners = async () => [
    parsed(await read(macLinkDeviceKey(device))),
    parsed(await read(macLinkPresenceKey(userId))),
  ]
  const older = { ...device, instanceId: 'a', connectedAt: 1 }
  const newer = { ...device, instanceId: 'b', connectedAt: 2 }
  const first = await relay.claim(older)
  const second = await relay.claim(newer)
  const trace: unknown[] = [first, second, await owners()]
  trace.push(await relay.renew({ ...older, epoch: first }), await owners())
  await relay.release({ ...older, epoch: first })
  trace.push(await owners())

  trace.push(await relay.bind({ ...session, deviceId: 'laptop', seen: undefined }))
  trace.push(await relay.bind({ ...session, deviceId: 'mini', seen: undefined }))
  const seen = await relay.binding(session)
  trace.push(seen?.deviceId, await relay.bind({ ...session, deviceId: 'mini', seen }))
  trace.push((await relay.binding(session))?.deviceId)

  await lose(macLinkEpochKey(device))
  trace.push(await relay.renew({ ...newer, epoch: second }), await owners())
  await relay.release({ ...newer, epoch: second })
  trace.push(await owners())
  return trace
}

describe.skipIf(process.env.ATLAS_TEST_REDIS_URL === undefined)(
  'the Mac link of two instances on a real Redis',
  () => {
    test('keeps a session on the Mac of its first call', async () => {
      const { rig, holderA, holderB, run } = setup()
      const laptop = rig.mac(holderA, 'laptop')
      const mini = rig.mac(holderB, 'mini')
      await laptop.connect()
      await mini.connect()
      await laptop.use()

      expect(await run()).toEqual(ranOn('laptop'))
      await mini.use()

      expect(await run()).toEqual(ranOn('laptop'))
      expect(mini.actions()).toBe(0)
    })

    test('lets an operator move win over a call whose channel is still opening', async () => {
      const { rig, holderA, holderB, run } = setup()
      const laptop = rig.mac(holderA, 'laptop')
      const mini = rig.mac(holderB, 'mini')
      await laptop.connect()
      await mini.connect()
      await laptop.use()
      const answerOpens = laptop.holdOpens()

      const pending = run()
      await until(() => laptop.opens() === 1)
      await mini.use(SESSION)
      answerOpens()

      expect(await pending).toEqual(ranOn('mini'))
      expect(laptop.actions()).toBe(0)
    })

    test('ignores the renewal and release of a replaced connection', async () => {
      const { userId, rig, holderA, holderB, run } = setup()
      const stale = rig.mac(holderA, 'laptop')
      const fresh = rig.mac(holderB, 'laptop')
      const record = macLinkDeviceKey({ userId, deviceId: 'laptop' })
      const redis = reader()
      await stale.connect()
      await fresh.connect()

      await stale.pong()
      await stale.drop()

      expect(stale.closes).toEqual([4409])
      expect(fresh.closes).toEqual([])
      expect(parsed(await redis.get(record))).toMatchObject({ instanceId: 'b' })
      expect(await run()).toEqual(ranOn('laptop'))
      expect(stale.actions()).toBe(0)
    })

    test('runs the ownership scripts the way the fake does', async () => {
      const userId = `mac-link-${crypto.randomUUID()}`
      const redis = reader()
      const hub = fakeRedisHub()
      const real = createMacLinkRelay({ url, instanceId: 'a' })
      const fake = createMacLinkRelay({
        url,
        instanceId: 'a',
        clients: { publisher: hub.client(), subscriber: hub.client() },
      })
      closers.push(() => real.close())

      const onReal = await ownershipTrace({
        relay: real,
        userId,
        read: (key) => redis.get(key),
        lose: (key) => redis.del(key),
      })
      const onFake = await ownershipTrace({
        relay: fake,
        userId,
        read: (key) => hub.client().get(key),
        lose: async (key) => hub.expire(key),
      })

      expect(onReal).toEqual(onFake)
    })
  },
)
