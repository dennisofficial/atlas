import { describe, expect, test } from 'bun:test'

import { linkRig, paper, settle, USER } from './link-rig.fixture'

const layouts = [
  { name: 'one instance', instances: ['a', 'a'] },
  { name: 'two instances', instances: ['a', 'b'] },
] as const

const setup = (instances: readonly [string, string]) => {
  const rig = linkRig()
  const first = rig.instance(instances[0])
  const second = instances[1] === instances[0] ? first : rig.instance(instances[1])
  const caller = rig.instance('caller')
  return { rig, caller, laptop: rig.mac(first, 'laptop'), mini: rig.mac(second, 'mini') }
}

for (const layout of layouts) {
  describe(`two Macs of one user on ${layout.name}`, () => {
    test('a second Mac never disconnects the first', async () => {
      const { laptop, mini } = setup(layout.instances)
      await laptop.connect()
      await mini.connect()
      await settle()

      expect(laptop.closes).toEqual([])
      expect(mini.closes).toEqual([])
    })

    test('each Mac can be opened by name, and only that Mac sees the open', async () => {
      const { caller, laptop, mini } = setup(layout.instances)
      await laptop.connect()
      await mini.connect()

      await caller.open({ userId: USER, deviceId: 'laptop', server: paper, waitMs: 0 })
      await caller.open({ userId: USER, deviceId: 'mini', server: paper, waitMs: 0 })

      expect(laptop.opens()).toBe(1)
      expect(mini.opens()).toBe(1)
    })

    test('a pong of one Mac does not hide the other', async () => {
      const { caller, laptop, mini } = setup(layout.instances)
      await laptop.connect()
      await mini.connect()
      await laptop.pong()
      await mini.pong()

      await caller.open({ userId: USER, deviceId: 'laptop', server: paper, waitMs: 0 })

      expect(laptop.opens()).toBe(1)
    })

    test('the other Mac leaving keeps this one and its channels', async () => {
      const { caller, laptop, mini } = setup(layout.instances)
      await laptop.connect()
      await mini.connect()
      const channel = await caller.open({
        userId: USER,
        deviceId: 'laptop',
        server: paper,
        waitMs: 0,
      })
      const reasons: string[] = []
      channel.onClosed((reason) => reasons.push(reason))

      await mini.drop()
      await settle()

      expect(reasons).toEqual([])
      expect(await caller.online(USER)).toBe(true)
    })

    test('the Mac leaving closes the channels opened on it', async () => {
      const { caller, laptop, mini } = setup(layout.instances)
      await laptop.connect()
      await mini.connect()
      const channel = await caller.open({
        userId: USER,
        deviceId: 'laptop',
        server: paper,
        waitMs: 0,
      })
      const reasons: string[] = []
      channel.onClosed((reason) => reasons.push(reason))

      await laptop.drop()
      await settle()

      expect(reasons).toEqual(['mac-disconnected'])
    })
  })

  describe(`the same Mac connecting again on ${layout.name}`, () => {
    test('replaces its own old socket with 4409 and leaves the new one alone', async () => {
      const rig = linkRig()
      const first = rig.instance(layout.instances[0])
      const second =
        layout.instances[1] === layout.instances[0] ? first : rig.instance(layout.instances[1])
      const stale = rig.mac(first, 'laptop')
      const fresh = rig.mac(second, 'laptop')
      const caller = rig.instance('caller')

      await stale.connect()
      await fresh.connect()
      await settle()
      await stale.pong()
      await caller.open({ userId: USER, deviceId: 'laptop', server: paper, waitMs: 0 })

      expect(stale.closes).toEqual([4409])
      expect(fresh.closes).toEqual([])
      expect(fresh.opens()).toBe(1)
      expect(stale.opens()).toBe(0)
    })
  })
}

describe('a host shutting down', () => {
  test('forgets the Macs it held at once', async () => {
    const rig = linkRig()
    const holder = rig.instance('a')
    const caller = rig.instance('b')
    const laptop = rig.mac(holder, 'laptop')
    await laptop.connect()

    await holder.close()

    expect(await caller.online(USER)).toBe(false)
  })
})
