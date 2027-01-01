import { describe, expect, test } from 'bun:test'
import {
  macLinkDeviceChannel,
  macLinkDeviceKey,
  macLinkEpochKey,
} from '@dltech/atlas-protocol/mac-link'

import type { RedisOp } from './fake-redis-hub.fixture'
import { browse, linkRig, ranOn, settle, USER } from './link-rig.fixture'

const DEVICE = { userId: USER, deviceId: 'laptop' }

const CHANNEL = macLinkDeviceChannel(DEVICE)

const RECORD = macLinkDeviceKey(DEVICE)

const removes = (op: RedisOp): boolean => op.command === 'eval' && op.keys.includes(RECORD)

const claims = (op: RedisOp): boolean => op.command !== 'get' && op.keys.includes(RECORD)

const setup = () => {
  const rig = linkRig()
  const holderA = rig.instance('a')
  const holderB = rig.instance('b')
  const caller = rig.instance('caller')
  return {
    rig,
    holderA,
    holderB,
    caller,
    stale: rig.mac(holderA, 'laptop'),
    fresh: rig.mac(holderB, 'laptop'),
  }
}

describe('a renewal from a connection that was replaced', () => {
  test('does not take the Mac back', async () => {
    const { rig, caller, stale, fresh } = setup()
    await stale.connect()
    const release = rig.hub.hold(CHANNEL)
    await fresh.connect()

    await stale.pong()
    release()
    await settle()

    expect(await browse({ host: caller })).toEqual(ranOn('laptop'))
    expect(fresh.actions()).toBe(1)
    expect(stale.actions()).toBe(0)
  })

  test('closes that connection even when the replacement notice is lost', async () => {
    const { rig, stale, fresh } = setup()
    await stale.connect()
    rig.hub.hold(CHANNEL)
    await fresh.connect()

    await stale.pong()

    expect(stale.closes).toEqual([4409])
    expect(fresh.closes).toEqual([])
  })
})

describe('a renewal after Redis lost its keys', () => {
  test('keeps the socket and takes the Mac back', async () => {
    const { rig, caller, stale } = setup()
    await stale.connect()
    rig.hub.expire(macLinkEpochKey(DEVICE))
    rig.hub.expire(RECORD)

    await stale.pong()

    expect(stale.closes).toEqual([])
    expect(await browse({ host: caller })).toEqual(ranOn('laptop'))
  })
})

describe('a release from a connection that was replaced', () => {
  test('keeps the claim another instance made while it was in flight', async () => {
    const { rig, caller, stale, fresh } = setup()
    await stale.connect()
    const deliver = rig.hub.hold(CHANNEL)
    const release = rig.hub.gate({ match: removes })

    const dropping = stale.drop()
    await release.reached
    await fresh.connect()
    release.release()
    await dropping
    deliver()

    expect(await rig.hub.client().get(RECORD)).not.toBeNull()
    expect(await browse({ host: caller })).toEqual(ranOn('laptop'))
    expect(fresh.actions()).toBe(1)
  })

  test('keeps the claim of a reconnect on the same instance', async () => {
    const { rig, holderA, caller, stale } = setup()
    await stale.connect()
    const reconnected = rig.mac(holderA, 'laptop')
    const release = rig.hub.gate({ match: removes })

    const dropping = stale.drop()
    await release.reached
    await reconnected.connect()
    release.release()
    await dropping

    expect(await rig.hub.client().get(RECORD)).not.toBeNull()
    expect(await browse({ host: caller })).toEqual(ranOn('laptop'))
    expect(reconnected.actions()).toBe(1)
  })
})

describe('the same Mac on two instances', () => {
  const skewed = [
    { name: 'equal clocks', first: 5_000, second: 5_000 },
    { name: 'a second clock that is behind', first: 9_000, second: 1_000 },
  ]

  for (const clocks of skewed) {
    test(`leaves only the later connection with ${clocks.name}`, async () => {
      const rig = linkRig()
      const older = rig.mac(rig.instance('a', { now: () => clocks.first }), 'laptop')
      const newer = rig.mac(rig.instance('b', { now: () => clocks.second }), 'laptop')

      await older.connect()
      await newer.connect()
      await settle()

      expect(older.closes).toEqual([4409])
      expect(newer.closes).toEqual([])
    })
  }

  test('leaves only the later one when its notice arrives before the earlier one is held', async () => {
    const { rig, stale, fresh } = setup()
    const claimed = rig.hub.gate({ match: claims, after: true })

    const first = stale.connect()
    await claimed.reached
    await fresh.connect()
    await settle()
    claimed.release()
    await first
    await settle()

    expect(stale.closes).toEqual([4409])
    expect(fresh.closes).toEqual([])
  })
})
