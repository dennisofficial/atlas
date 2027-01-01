import { describe, expect, test } from 'bun:test'
import {
  MAC_LINK_PRESENCE_TTL_SECONDS,
  macLinkChannel,
  macLinkPresenceKey,
  macLinkSeenKey,
  macRelayFrameSchema,
  type MacHostFrame,
} from '@dltech/atlas-protocol/mac-link'

import { EMacRoute } from '../port'
import { linkRig, paper, settle, signalWait, USER } from './link-rig.fixture'

const legacyPresenceOf = async (rig: ReturnType<typeof linkRig>): Promise<unknown> => {
  const raw = await rig.hub.client().get(macLinkPresenceKey(USER))
  return raw === null ? undefined : JSON.parse(raw)
}

const oldInstanceHolding = async (rig: ReturnType<typeof linkRig>, deviceId: string) => {
  const client = rig.hub.client()
  const received: MacHostFrame[] = []
  await client.subscribe(macLinkChannel(USER))
  client.on('message', ((_channel: string, raw: string) => {
    const parsed = macRelayFrameSchema.parse(JSON.parse(raw))
    if (parsed.target !== 'old' || parsed.frame.type === 'pong') return
    const frame = parsed.frame
    if (frame.type !== 'open') return
    received.push(frame)
    void client.publish(
      macLinkChannel(USER),
      JSON.stringify({
        origin: 'old',
        target: parsed.origin,
        frame: { type: 'opened', channelId: frame.channelId },
      }),
    )
  }) as (...args: never[]) => void)
  await client.set(
    macLinkPresenceKey(USER),
    JSON.stringify({ instanceId: 'old', deviceId }),
    'EX',
    MAC_LINK_PRESENCE_TTL_SECONDS,
  )
  await client.set(macLinkSeenKey(USER), deviceId, 'EX', 120)
  return { received }
}

describe('a Mac held by an old instance', () => {
  test('is reachable from a new instance in the old frame format', async () => {
    const rig = linkRig()
    const old = await oldInstanceHolding(rig, 'laptop')
    const caller = rig.instance('new')

    await caller.open({ userId: USER, deviceId: 'laptop', server: paper, waitMs: 0 })

    expect(old.received).toHaveLength(1)
  })

  test('can be routed to beside a Mac held by a new instance', async () => {
    const rig = linkRig()
    await oldInstanceHolding(rig, 'laptop')
    const holder = rig.instance('new')
    await rig.mac(holder, 'mini').connect()
    await rig.hub
      .client()
      .set(
        macLinkPresenceKey(USER),
        JSON.stringify({ instanceId: 'old', deviceId: 'laptop' }),
        'EX',
        MAC_LINK_PRESENCE_TTL_SECONDS,
      )
    await holder.bind({ userId: USER, sessionId: 's1', deviceId: 'laptop', seen: undefined })

    const route = await holder.route({
      userId: USER,
      sessionId: 's1',
      wait: signalWait(20),
      mayMove: false,
    })

    expect(route).toMatchObject({ kind: EMacRoute.Ready, deviceId: 'laptop', moved: false })
  })
})

describe('the presence key an old instance reads', () => {
  test('names the Mac that connected last and does not flip on pongs', async () => {
    const rig = linkRig()
    const holder = rig.instance('new')
    const laptop = rig.mac(holder, 'laptop')
    const mini = rig.mac(holder, 'mini')
    await laptop.connect()
    await mini.connect()
    await laptop.pong()
    await mini.pong()
    await laptop.pong()

    expect(await legacyPresenceOf(rig)).toMatchObject({ instanceId: 'new', deviceId: 'mini' })
  })

  test('passes to the remaining Mac after that one leaves', async () => {
    const rig = linkRig()
    const holder = rig.instance('new')
    const laptop = rig.mac(holder, 'laptop')
    const mini = rig.mac(holder, 'mini')
    await laptop.connect()
    await mini.connect()

    await mini.drop()
    await laptop.pong()

    expect(await legacyPresenceOf(rig)).toMatchObject({ instanceId: 'new', deviceId: 'laptop' })
  })

  test('an open from an old instance reaches the Mac the key names', async () => {
    const rig = linkRig()
    const holder = rig.instance('new')
    const laptop = rig.mac(holder, 'laptop')
    const mini = rig.mac(holder, 'mini')
    await laptop.connect()
    await mini.connect()

    await rig.hub.client().publish(
      macLinkChannel(USER),
      JSON.stringify({
        origin: 'old',
        target: 'new',
        frame: { type: 'open', channelId: 'c-old', server: paper },
      }),
    )
    await settle()

    expect(mini.opens()).toBe(1)
    expect(laptop.opens()).toBe(0)
  })
})
