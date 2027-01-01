import { describe, expect, test } from 'bun:test'
import {
  MAC_LINK_MEMORY_TTL_SECONDS,
  macLinkAffinityKey,
  macLinkDeviceSeenKey,
  macLinkSeenKey,
} from '@dltech/atlas-protocol/mac-link'

import { EMacRoute } from '../port'
import { linkRig, paper, settle, signalWait, USER } from './link-rig.fixture'

const SESSION = 's1'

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
    laptop: rig.mac(holderA, 'laptop'),
    mini: rig.mac(holderB, 'mini'),
  }
}

const routeOf = (
  host: ReturnType<typeof setup>['caller'],
  args: { sessionId?: string; mayMove?: boolean; waitMs?: number } = {},
) =>
  host.route({
    userId: USER,
    sessionId: args.sessionId ?? SESSION,
    wait: signalWait(args.waitMs ?? 20),
    mayMove: args.mayMove ?? false,
  })

const ready = (deviceId: string, moved = false) => ({ kind: EMacRoute.Ready, deviceId, moved })

const pin = (host: ReturnType<typeof setup>['caller'], deviceId: string, sessionId = SESSION) =>
  host.bind({ userId: USER, sessionId, deviceId, seen: undefined })

describe('choosing a Mac for a session with no affinity', () => {
  test('takes the Mac the operator used most recently', async () => {
    const { caller, laptop, mini } = setup()
    await laptop.connect()
    await mini.connect()
    await mini.use()
    await laptop.use()

    expect(await routeOf(caller)).toMatchObject(ready('laptop'))
  })

  test('takes the most recently connected Mac when no app reports activity', async () => {
    const { caller, laptop, mini } = setup()
    await laptop.connect()
    await mini.connect()
    await laptop.pong()

    expect(await routeOf(caller)).toMatchObject(ready('mini'))
  })

  test('prefers a Mac that reported activity over a later one that never did', async () => {
    const { caller, laptop, mini } = setup()
    await laptop.connect()
    await laptop.use()
    await mini.connect()

    expect(await routeOf(caller)).toMatchObject(ready('laptop'))
  })

  test('answers offline for a user with no Mac', async () => {
    const { caller } = setup()

    expect(await routeOf(caller)).toEqual({ kind: EMacRoute.Offline })
  })
})

describe('a session that has run on a Mac', () => {
  test('stays on it while the operator uses another', async () => {
    const { caller, laptop, mini } = setup()
    await laptop.connect()
    await mini.connect()
    await pin(caller, 'laptop')
    await mini.use()

    expect(await routeOf(caller)).toMatchObject(ready('laptop'))
  })

  test('stays on it after that Mac and the calling instance restart', async () => {
    const { rig, caller, laptop, mini } = setup()
    await laptop.connect()
    await mini.connect()
    await pin(caller, 'laptop')
    await laptop.drop()

    const restarted = rig.instance('a-2')
    await rig.mac(restarted, 'laptop').connect()
    await mini.use()

    expect(await routeOf(rig.instance('caller-2'))).toMatchObject(ready('laptop'))
  })

  test('keeps the affinity for days and renews it on use', async () => {
    const { rig, caller, laptop } = setup()
    await laptop.connect()
    await pin(caller, 'laptop')
    const key = macLinkAffinityKey({ userId: USER, sessionId: SESSION })

    expect(MAC_LINK_MEMORY_TTL_SECONDS).toBeGreaterThanOrEqual(7 * 24 * 60 * 60)
    expect(rig.hub.ttlOf(key)).toBe(MAC_LINK_MEMORY_TTL_SECONDS)

    rig.hub.expire(key)
    await pin(caller, 'laptop')

    expect(rig.hub.ttlOf(key)).toBe(MAC_LINK_MEMORY_TTL_SECONDS)
  })

  test('waits for its own Mac to come back although another is online', async () => {
    const { caller, laptop, mini } = setup()
    await laptop.connect()
    await mini.connect()
    await pin(caller, 'laptop')
    await laptop.drop()

    const pending = routeOf(caller, { waitMs: 5_000 })
    await settle()
    await mini.pong()
    await laptop.connect()

    expect(await pending).toMatchObject(ready('laptop'))
  })

  test('does not move to another Mac while its own is away', async () => {
    const { caller, laptop, mini } = setup()
    await laptop.connect()
    await mini.connect()
    await pin(caller, 'laptop')
    await laptop.drop()

    expect(await routeOf(caller)).toEqual({ kind: EMacRoute.Elsewhere })
    expect(mini.opens()).toBe(0)
  })

  test('answers at once when its own Mac has been gone for long', async () => {
    const { rig, caller, laptop, mini } = setup()
    await laptop.connect()
    await mini.connect()
    await pin(caller, 'laptop')
    await laptop.drop()
    rig.hub.expire(macLinkDeviceSeenKey({ userId: USER, deviceId: 'laptop' }))
    rig.hub.expire(macLinkSeenKey(USER))
    await mini.pong()
    const startedAt = Date.now()

    expect(await routeOf(caller, { waitMs: 60_000 })).toEqual({ kind: EMacRoute.Elsewhere })
    expect(Date.now() - startedAt).toBeLessThan(1_000)
  })

  test('starts fresh on the connected Mac when the call may move', async () => {
    const { caller, laptop, mini } = setup()
    await laptop.connect()
    await mini.connect()
    await pin(caller, 'laptop')
    await laptop.drop()

    expect(await routeOf(caller, { mayMove: true })).toMatchObject(ready('mini', true))
  })

  test('answers offline when no Mac is left', async () => {
    const { caller, laptop } = setup()
    await laptop.connect()
    await pin(caller, 'laptop')
    await laptop.drop()

    expect(await routeOf(caller, { mayMove: true })).toEqual({ kind: EMacRoute.Offline })
  })

  test('moves when the operator acts in its Browser pane on another Mac', async () => {
    const { caller, laptop, mini } = setup()
    await laptop.connect()
    await mini.connect()
    await pin(caller, 'laptop')

    await mini.use(SESSION)

    expect(await routeOf(caller)).toMatchObject(ready('mini'))
  })

  test('leaves other sessions where they are', async () => {
    const { caller, laptop, mini } = setup()
    await laptop.connect()
    await mini.connect()
    await pin(caller, 'laptop', 'other')

    await mini.use(SESSION)

    expect(await routeOf(caller, { sessionId: 'other' })).toMatchObject(ready('laptop'))
  })
})

describe('opening an MCP server on the Mac', () => {
  test('uses the only Mac', async () => {
    const { caller, laptop } = setup()
    await laptop.connect()

    await caller.open({ userId: USER, sessionId: SESSION, server: paper, waitMs: 0 })

    expect(laptop.opens()).toBe(1)
  })

  test('follows the session to its Mac and does not move it', async () => {
    const { caller, laptop, mini } = setup()
    await laptop.connect()
    await mini.connect()
    await pin(caller, 'laptop')

    await caller.open({ userId: USER, sessionId: SESSION, server: paper, waitMs: 0 })

    expect(laptop.opens()).toBe(1)
    expect(mini.opens()).toBe(0)
    expect(await routeOf(caller)).toMatchObject(ready('laptop'))
  })

  test('falls back to the default Mac when the session Mac is away', async () => {
    const { caller, laptop, mini } = setup()
    await laptop.connect()
    await mini.connect()
    await pin(caller, 'laptop')
    await laptop.drop()

    await caller.open({ userId: USER, sessionId: SESSION, server: paper, waitMs: 0 })

    expect(mini.opens()).toBe(1)
    await mini.drop()
  })
})
