import { describe, expect, test } from 'bun:test'
import {
  EBrowserAction,
  macLinkDeviceSeenKey,
  macLinkSeenKey,
} from '@dltech/atlas-protocol/mac-link'

import { BROWSER_INTERRUPTED_MESSAGE } from '../../browser/mac-browser-control'
import { browse, linkRig, ranOn, until, USER } from './link-rig.fixture'

const SESSION = 's1'

const OPEN = { action: EBrowserAction.Open, url: 'https://example.com/' } as const

const setup = async () => {
  const rig = linkRig()
  const holderA = rig.instance('a')
  const holderB = rig.instance('b')
  const caller = rig.instance('caller')
  const laptop = rig.mac(holderA, 'laptop')
  const mini = rig.mac(holderB, 'mini')
  await laptop.connect()
  await mini.connect()
  return { rig, holderA, caller, laptop, mini }
}

describe('the operator moving a session while a call is on its way', () => {
  test('wins over a call that was waiting for the earlier Mac', async () => {
    const { rig, caller, laptop, mini } = await setup()
    await laptop.use(SESSION)
    await laptop.drop()

    const pending = browse({ host: caller })
    await until(() => rig.hub.subscriptions().length > 0)
    await mini.use(SESSION)
    await laptop.connect()

    expect(await pending).toEqual(ranOn('mini'))
    expect(laptop.actions()).toBe(0)
    expect(await browse({ host: caller })).toEqual(ranOn('mini'))
  })

  test('wins over a call whose channel was still opening', async () => {
    const { caller, laptop, mini } = await setup()
    await laptop.use(SESSION)
    const release = laptop.holdOpens()

    const pending = browse({ host: caller })
    await until(() => laptop.opens() === 1)
    await mini.use(SESSION)
    release()

    expect(await pending).toEqual(ranOn('mini'))
    expect(laptop.actions()).toBe(0)
    expect(await browse({ host: caller })).toEqual(ranOn('mini'))
  })

  test('wins over a call about to move away from the Mac the operator just chose', async () => {
    const { rig, caller, holderA, laptop, mini } = await setup()
    await laptop.use(SESSION)
    await laptop.drop()
    rig.hub.expire(macLinkSeenKey(USER))
    rig.hub.expire(macLinkDeviceSeenKey({ userId: USER, deviceId: 'laptop' }))
    const release = mini.holdOpens()

    const pending = browse({ host: caller, input: OPEN })
    await until(() => mini.opens() === 1)
    await laptop.connect()
    await holderA.activity({ userId: USER, deviceId: 'laptop', sessionId: SESSION })
    release()

    expect(await pending).toEqual(ranOn('laptop'))
    expect(mini.actions()).toBe(0)
  })
})

describe('two first calls of one session at the same time', () => {
  test('run on the same Mac', async () => {
    const { caller, laptop, mini } = await setup()
    await laptop.use()
    const releaseLaptop = laptop.holdOpens()
    const releaseMini = mini.holdOpens()

    const first = browse({ host: caller })
    await until(() => laptop.opens() === 1)
    await mini.use()
    const second = browse({ host: caller })
    await until(() => mini.opens() === 1)
    releaseLaptop()
    expect(await first).toEqual(ranOn('laptop'))
    releaseMini()

    expect(await second).toEqual(ranOn('laptop'))
    expect(mini.actions()).toBe(0)
  })
})

describe('a call that is interrupted while its channel opens', () => {
  test('leaves the session unbound', async () => {
    const { caller, laptop, mini } = await setup()
    await laptop.use()
    const release = laptop.holdOpens()
    const controller = new AbortController()

    const pending = browse({ host: caller, signal: controller.signal })
    await until(() => laptop.opens() === 1)
    controller.abort()
    release()

    expect(await pending).toEqual({ ok: false, message: BROWSER_INTERRUPTED_MESSAGE })
    await mini.use()
    expect(await browse({ host: caller })).toEqual(ranOn('mini'))
  })
})
