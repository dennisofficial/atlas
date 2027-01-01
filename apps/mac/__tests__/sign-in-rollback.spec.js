import { describe, expect, test } from 'bun:test'

import { openCookieJar } from '../sign-in-jar.js'
import { replaceSignIns } from '../sign-in-replace.js'
import { COOKIES_LEFT } from '../sign-in-rollback.js'
import { SECRET, cookie, fakeCookieStore } from './sign-in-fixture.js'
import { NOW, apply, fileOf, setup } from './sign-in-setup.js'

const CANCELLED = 'The browser action was cancelled'
const RESTORED = `${CANCELLED}. The cookies from before were restored.`
const AROUND = `${CANCELLED}. The cookies from before were restored, except ones the site changed in the meantime.`

const old = cookie({ value: 'old' })
const fresh = cookie({ value: 'fresh' })
const stale = cookie({ name: 'stale', domain: 'stripe.com', value: 'stale' })
const added = cookie({ name: 'added', domain: 'stripe.com', value: 'added' })

const sorted = (cookies) => [...cookies].sort((a, b) => a.name.localeCompare(b.name))

const cancelling = ({ on, nth = 1, meanwhile = () => undefined }) => {
  const controller = new AbortController()
  let seen = 0
  const after = (command) => {
    if (command.method !== on) return
    seen += 1
    if (seen !== nth) return
    meanwhile(command)
    controller.abort()
  }
  return { signal: controller.signal, after }
}

const cancelledApply = async ({ before, file = [cookie()], ...cancel }) => {
  const { signal, after } = cancelling(cancel)
  const { run, store } = setup({ cookies: before, faults: { after } })
  const result = await run(apply, { signIns: fileOf(file), signal })
  return { result, held: sorted(store.values()), store }
}

const replace = async ({ store, cookies, now = () => NOW }) => {
  const jar = await openCookieJar({ createCookiePage: store.createCookiePage, partition: 'p' })
  const replaced = await replaceSignIns({
    jar,
    sites: ['stripe.com'],
    cookies,
    now,
    signal: new AbortController().signal,
  })
  jar.close()
  return replaced
}

describe('a rollback keeps what happened during the apply', () => {
  test('keeps a cookie the site refreshed after the apply wrote it', async () => {
    const { result, held } = await cancelledApply({
      before: [old, stale],
      on: 'Network.setCookies',
      meanwhile: ({ write }) => write(fresh),
    })

    expect(result).toEqual({ ok: false, message: AROUND })
    expect(held).toEqual(sorted([fresh, stale]))
    expect(result.message).not.toContain(SECRET)
  })

  test('keeps a cookie that appeared and that the apply never removed', async () => {
    const { result, held } = await cancelledApply({
      before: [old],
      on: 'Network.setCookies',
      meanwhile: ({ write }) => write(added),
    })

    expect(result).toEqual({ ok: false, message: RESTORED })
    expect(held).toEqual(sorted([old, added]))
  })

  test('does not bring back a cookie the site removed after the apply wrote it', async () => {
    const { result, held } = await cancelledApply({
      before: [old, stale],
      on: 'Network.setCookies',
      meanwhile: ({ erase }) => erase(old),
    })

    expect(result).toEqual({ ok: false, message: AROUND })
    expect(held).toEqual([stale])
  })

  test('keeps the new value of a cookie the apply removed', async () => {
    const renewed = { ...stale, value: 'renewed' }
    const { result, held } = await cancelledApply({
      before: [old, stale],
      on: 'Network.setCookies',
      meanwhile: ({ write }) => write(renewed),
    })

    expect(result).toEqual({ ok: false, message: AROUND })
    expect(held).toEqual(sorted([old, renewed]))
  })

  test('leaves a cookie it had not changed yet', async () => {
    const { result, held, store } = await cancelledApply({
      before: [old, stale],
      on: 'Network.deleteCookies',
      meanwhile: ({ write }) => write(fresh),
    })

    expect(result).toEqual({ ok: false, message: RESTORED })
    expect(held).toEqual(sorted([fresh, stale]))
    expect(store.sent.filter((method) => method === 'Network.setCookies')).toHaveLength(1)
  })

  test('puts back a cookie that appeared during the run and was removed by it', async () => {
    let written = false
    const { signal, after } = cancelling({ on: 'Network.getAllCookies', nth: 4 })
    const { run, store } = setup({
      cookies: [old],
      faults: {
        after: (command) => {
          if (command.method === 'Network.setCookies' && !written) {
            written = true
            command.write(added)
          }
          after(command)
        },
      },
    })

    const result = await run(apply, { signIns: fileOf([cookie()]), signal })

    expect(result).toEqual({ ok: false, message: RESTORED })
    expect(sorted(store.values())).toEqual(sorted([old, added]))
  })

  test('restores the value from before, not what the page wrote once it was gone', async () => {
    const anonymous = cookie({ value: 'anonymous' })
    let written = false
    const after = ({ method, write }) => {
      if (method !== 'Network.deleteCookies' || written) return
      written = true
      write(anonymous)
    }
    const store = fakeCookieStore([old], { after, drop: (entry) => entry.value === SECRET })

    const replaced = await replace({
      store,
      cookies: [cookie({ name: 'token', domain: 'stripe.com' })],
    })

    expect(replaced).toEqual({ ok: false, unstable: true, left: COOKIES_LEFT.Restored })
    expect(store.values()).toEqual([old])
  })

  test('restores the earlier cookie when the browser stored the written one differently', async () => {
    const plain = cookie()
    delete plain.priority
    let writes = 0
    const after = ({ method, write }) => {
      if (method !== 'Network.setCookies') return
      writes += 1
      if (writes <= 3) write({ ...plain, priority: 'Medium' })
    }
    const store = fakeCookieStore([old], { after })

    const replaced = await replace({ store, cookies: [plain] })

    expect(replaced).toMatchObject({ ok: false, unstable: true })
    expect(store.values()).toEqual([old])
  })
})

describe('a cookie the browser stores under another domain spelling', () => {
  const shouting = cookie({ domain: 'Dashboard.Stripe.com' })
  const lowering = ({ method, write, erase }) => {
    if (method === 'Network.setCookies' && erase(shouting)) write(cookie())
  }

  test.each([
    ['removes it again', []],
    ['puts the earlier one back over it', [old]],
  ])('the rollback %s', async (_label, before) => {
    const store = fakeCookieStore(before, { after: lowering })

    expect(await replace({ store, cookies: [shouting] })).toMatchObject({
      unstable: true,
      left: COOKIES_LEFT.Restored,
    })

    expect(store.values()).toEqual(before)
  })
})

describe('the expiry of the cookies from before', () => {
  const refusing = { reject: (cookies) => cookies.some((entry) => entry.value === SECRET) }

  test('restores one that expires within a minute', async () => {
    const brief = cookie({ name: 'brief', value: 'brief', expires: NOW / 1000 + 30 })
    const store = fakeCookieStore([brief], refusing)

    expect(await replace({ store, cookies: [cookie()] })).toMatchObject({
      left: COOKIES_LEFT.Restored,
    })

    expect(store.values()).toEqual([brief])
  })

  test('leaves out one that has expired by the time of the rollback', async () => {
    const brief = cookie({ name: 'brief', value: 'brief', expires: NOW / 1000 + 30 })
    let time = NOW
    const after = ({ method }) => {
      if (method === 'Network.deleteCookies') time = NOW + 40_000
    }
    const store = fakeCookieStore([brief, old], { ...refusing, after })

    expect(await replace({ store, cookies: [cookie()], now: () => time })).toMatchObject({
      left: COOKIES_LEFT.Restored,
    })

    expect(store.values()).toEqual([old])
  })
})
