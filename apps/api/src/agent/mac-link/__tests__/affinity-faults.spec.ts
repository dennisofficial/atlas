import { describe, expect, test } from 'bun:test'
import { macLinkAffinityKey } from '@dltech/atlas-protocol/mac-link'

import { BROWSER_UNROUTED_MESSAGE } from '../../browser/mac-browser-control'
import type { RedisOp } from './fake-redis-hub.fixture'
import { browse, linkRig, ranOn, USER } from './link-rig.fixture'

const SESSION = 's1'

const AFFINITY = macLinkAffinityKey({ userId: USER, sessionId: SESSION })

const reads = (op: RedisOp): boolean => op.command === 'get' && op.keys.includes(AFFINITY)

const writes = (op: RedisOp): boolean => op.command !== 'get' && op.keys.includes(AFFINITY)

const setup = async () => {
  const rig = linkRig()
  const holderA = rig.instance('a')
  const holderB = rig.instance('b')
  const caller = rig.instance('caller')
  const laptop = rig.mac(holderA, 'laptop')
  const mini = rig.mac(holderB, 'mini')
  await laptop.connect()
  await mini.connect()
  return { rig, caller, laptop, mini }
}

describe('a browser call when Redis fails on the session affinity', () => {
  test('fails and sends nothing when the affinity cannot be read', async () => {
    const { rig, caller, laptop, mini } = await setup()
    await laptop.use(SESSION)
    await mini.use()
    rig.hub.failWhen(reads)

    expect(await browse({ host: caller })).toEqual({
      ok: false,
      message: BROWSER_UNROUTED_MESSAGE,
      unreached: true,
    })
    expect(laptop.opens() + mini.opens()).toBe(0)
  })

  test('fails and sends nothing when the first binding cannot be stored', async () => {
    const { rig, caller, laptop, mini } = await setup()
    rig.hub.failWhen(writes)

    expect(await browse({ host: caller })).toEqual({
      ok: false,
      message: BROWSER_UNROUTED_MESSAGE,
      unreached: true,
    })
    expect(laptop.actions() + mini.actions()).toBe(0)
  })

  test('runs on the bound Mac when only the renewal fails', async () => {
    const { rig, caller, laptop, mini } = await setup()
    await laptop.use(SESSION)
    await mini.use()
    rig.hub.failWhen(writes)

    expect(await browse({ host: caller })).toEqual(ranOn('laptop'))
  })
})
