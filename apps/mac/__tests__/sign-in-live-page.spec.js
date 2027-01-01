import { describe, expect, test } from 'bun:test'

import { openCookieJar } from '../sign-in-jar.js'
import { replaceSignIns } from '../sign-in-replace.js'
import { COOKIES_LEFT } from '../sign-in-rollback.js'
import { cookie, fakeCookieStore } from './sign-in-fixture.js'
import { NOW, apply, fileOf, setup } from './sign-in-setup.js'

const sites = ['stripe.com']
const DAY = 24 * 60 * 60

const old = cookie({ value: 'old' })
const analytics = cookie({ name: '_ga', domain: '.stripe.com', value: 'analytics' })
const reborn = cookie({ name: 'reborn', domain: 'stripe.com', value: 'again' })

const sorted = (cookies) => [...cookies].sort((a, b) => a.name.localeCompare(b.name))

const writing = (written, { times = Number.POSITIVE_INFINITY } = {}) => {
  let left = times
  return ({ method, write }) => {
    if (method !== 'Network.setCookies' || left === 0) return
    left -= 1
    write(written)
  }
}

const replace = async ({ store, cookies }) => {
  const jar = await openCookieJar({ createCookiePage: store.createCookiePage, partition: 'p' })
  const replaced = await replaceSignIns({
    jar,
    sites,
    cookies,
    now: () => NOW,
    signal: new AbortController().signal,
  })
  jar.close()
  return replaced
}

describe('a page that writes cookies while they are replaced', () => {
  test('removes a cookie that came back once', async () => {
    const store = fakeCookieStore([old, reborn], { after: writing(reborn, { times: 1 }) })

    expect(await replace({ store, cookies: [cookie()] })).toEqual({ ok: true })

    expect(store.values()).toEqual([cookie()])
  })

  test('removes an analytics cookie the page added once', async () => {
    const store = fakeCookieStore([old], { after: writing(analytics, { times: 1 }) })

    expect(await replace({ store, cookies: [cookie()] })).toEqual({ ok: true })

    expect(store.values()).toEqual([cookie()])
  })

  test('gives up and restores when a removed cookie keeps coming back', async () => {
    const store = fakeCookieStore([old, reborn], { after: writing(reborn) })

    expect(await replace({ store, cookies: [cookie()] })).toEqual({
      ok: false,
      unstable: true,
      left: COOKIES_LEFT.Restored,
    })

    expect(sorted(store.values())).toEqual(sorted([old, reborn]))
  })

  test('counts the earlier cookies as restored despite a new cookie of the page', async () => {
    const store = fakeCookieStore([old], { after: writing(analytics) })

    expect(await replace({ store, cookies: [cookie()] })).toMatchObject({
      ok: false,
      left: COOKIES_LEFT.Restored,
    })

    expect(store.values()).toContainEqual(old)
    expect(store.values()).not.toContainEqual(cookie())
  })

  test('does not count them restored while a cookie of the file stays', async () => {
    const added = cookie({ name: 'added', domain: 'stripe.com' })
    let writes = 0
    const after = ({ method, write }) => {
      if (method === 'Network.setCookies') writes += 1
      if (method === 'Network.deleteCookies' && writes > 0) write(added)
    }
    const store = fakeCookieStore([old], { after, drop: (entry) => entry.value === 'dropped' })

    const replaced = await replace({
      store,
      cookies: [added, cookie({ name: 'refused', value: 'dropped' })],
    })

    expect(replaced).toMatchObject({ ok: false, left: COOKIES_LEFT.Mixed })
  })

  test('tells the agent a page may be changing the cookies', async () => {
    const { run, store } = setup({ cookies: [old, reborn], faults: { after: writing(reborn) } })

    const result = await run(apply, { signIns: fileOf([cookie()]) })

    expect(result).toEqual({
      ok: false,
      message:
        'The cookies of these sites did not stay as the file has them, so an open page may be changing them. The cookies from before were restored.',
    })
    expect(sorted(store.values())).toEqual(sorted([old, reborn]))
  })
})

describe('the attributes of a stored cookie', () => {
  const rewriting = (changed) => {
    let done = false
    return ({ method, write }) => {
      if (method !== 'Network.setCookies' || done) return
      done = true
      write(changed)
    }
  }

  const expiring = cookie({ expires: NOW / 1000 + 30 * DAY })

  test.each([
    ['httpOnly', { httpOnly: false }],
    ['secure', { secure: false }],
    ['sameSite', { sameSite: 'None' }],
    ['priority', { priority: 'Low' }],
    ['sourceScheme', { sourceScheme: 'NonSecure' }],
    ['sourcePort', { sourcePort: 80 }],
    ['a later expiry', { expires: NOW / 1000 + 60 * DAY }],
    ['an earlier expiry', { expires: NOW / 1000 + DAY }],
    ['no expiry', { expires: undefined }],
  ])('sets a cookie again when %s differs', async (_label, changed) => {
    const store = fakeCookieStore([], { after: rewriting({ ...expiring, ...changed }) })

    expect(await replace({ store, cookies: [expiring] })).toEqual({ ok: true })

    expect(store.values()).toEqual([expiring])
    expect(store.sent.filter((method) => method === 'Network.setCookies')).toHaveLength(2)
  })

  test('accepts an expiry the browser cut to 400 days', async () => {
    const far = cookie({ expires: NOW / 1000 + 900 * DAY })
    const cut = { ...far, expires: NOW / 1000 + 400 * DAY }
    const store = fakeCookieStore([], { after: rewriting(cut) })

    expect(await replace({ store, cookies: [far] })).toEqual({ ok: true })

    expect(store.values()).toEqual([cut])
  })

  test('drops a cookie that expires within a minute', async () => {
    const store = fakeCookieStore([old])

    await replace({
      store,
      cookies: [cookie({ name: 'brief', expires: NOW / 1000 + 30 }), cookie()],
    })

    expect(store.values()).toEqual([cookie()])
  })
})
