import { describe, expect, test } from 'bun:test'
import {
  macLinkAffinityKey,
  macLinkChannel,
  macRelayFrameSchema,
  type MacRelayFrame,
} from '@dltech/atlas-protocol/mac-link'

import { linkRig, settle, USER } from './link-rig.fixture'

const SESSION = 's1'

const setup = async () => {
  const rig = linkRig()
  const holder = rig.instance('new')
  const elsewhere = rig.instance('other')
  const replies: MacRelayFrame[] = []
  const old = rig.hub.client()
  await old.subscribe(macLinkChannel(USER))
  old.on('message', ((_channel: string, raw: string) => {
    const parsed = macRelayFrameSchema.parse(JSON.parse(raw))
    if (parsed.target === 'old') replies.push(parsed)
  }) as (...args: never[]) => void)
  const openFromOld = async (): Promise<void> => {
    await old.publish(
      macLinkChannel(USER),
      JSON.stringify({
        origin: 'old',
        target: 'new',
        frame: {
          type: 'open',
          channelId: 'c-old',
          server: { name: 'atlas-browser', transport: { kind: 'browser', sessionId: SESSION } },
        },
      }),
    )
    await settle()
  }
  return { rig, holder, elsewhere, replies, openFromOld }
}

describe('a browser open from an old instance', () => {
  test('reaches the Mac of the session, not the one the old key names', async () => {
    const { rig, holder, replies, openFromOld } = await setup()
    const laptop = rig.mac(holder, 'laptop')
    const mini = rig.mac(holder, 'mini')
    await laptop.connect()
    await mini.connect()
    await laptop.use(SESSION)

    await openFromOld()

    expect(laptop.opens()).toBe(1)
    expect(mini.opens()).toBe(0)
    expect(replies.map((reply) => reply.frame.type)).toEqual(['opened'])
  })

  test('fails when the session is on a Mac this instance does not hold', async () => {
    const { rig, holder, elsewhere, replies, openFromOld } = await setup()
    const laptop = rig.mac(elsewhere, 'laptop')
    const mini = rig.mac(holder, 'mini')
    await laptop.connect()
    await laptop.use(SESSION)
    await mini.connect()

    await openFromOld()

    expect(mini.opens()).toBe(0)
    expect(laptop.opens()).toBe(0)
    expect(replies.map((reply) => reply.frame.type)).toEqual(['open-failed'])
  })

  test('fails when the affinity of the session cannot be read', async () => {
    const { rig, holder, replies, openFromOld } = await setup()
    const mini = rig.mac(holder, 'mini')
    await mini.connect()
    const affinity = macLinkAffinityKey({ userId: USER, sessionId: SESSION })
    rig.hub.failWhen((op) => op.keys.includes(affinity))

    await openFromOld()

    expect(mini.opens()).toBe(0)
    expect(replies.map((reply) => reply.frame.type)).toEqual(['open-failed'])
  })
})
