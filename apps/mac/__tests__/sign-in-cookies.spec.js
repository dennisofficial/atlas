import { describe, expect, test } from 'bun:test'

import { openCookieJar } from '../sign-in-jar.js'
import { replaceSignIns } from '../sign-in-replace.js'
import { COOKIES_LEFT } from '../sign-in-rollback.js'
import { hostInSites, siteListOf } from '../sign-in-sites.js'
import { cookie, fakeCookieStore } from './sign-in-fixture.js'

const sites = ['stripe.com']

const other = cookie({ name: 'other', domain: 'notstripe.com', value: 'untouched' })
const partitioned = cookie({
  name: 'chip',
  domain: '.stripe.com',
  partitionKey: { topLevelSite: 'https://shop.com', hasCrossSiteAncestor: true },
})

const replace = async ({ store, cookies, now = Date.now() }) => {
  const jar = await openCookieJar({ createCookiePage: store.createCookiePage, partition: 'p' })
  const signal = new AbortController().signal
  const replaced = await replaceSignIns({ jar, sites, cookies, now: () => now, signal })
  jar.close()
  return replaced
}

const sorted = (cookies) => [...cookies].sort((a, b) => a.name.localeCompare(b.name))

describe('sign-in sites', () => {
  test('matches a site and its subdomains at a dot boundary', () => {
    for (const host of ['stripe.com', '.stripe.com', 'a.b.Stripe.com']) {
      expect(hostInSites({ host, sites })).toBe(true)
    }
    for (const host of ['notstripe.com', '.notstripe.com', 'stripe.com.evil.com', 'com']) {
      expect(hostInSites({ host, sites })).toBe(false)
    }
  })

  test('normalizes and dedupes host names', () => {
    expect(siteListOf([' Stripe.com', 'stripe.com', 'app.linear.app', 'shop.test'])).toEqual([
      'stripe.com',
      'app.linear.app',
      'shop.test',
    ])
  })

  test.each([
    'com',
    'co.uk',
    'github.io',
    'localhost',
    '127.0.0.1',
    '192.168.0.10',
    '[::1]',
    '.stripe.com',
    'https://stripe.com',
    'stripe.com/path',
    '*.stripe.com',
    '',
    7,
  ])('refuses %p', (site) => {
    expect(siteListOf([site])).toBeUndefined()
    expect(siteListOf(['stripe.com', site])).toBeUndefined()
  })

  test('takes 1 to 10 sites', () => {
    expect(siteListOf([])).toBeUndefined()
    expect(siteListOf(undefined)).toBeUndefined()
    expect(siteListOf(Array.from({ length: 11 }, (_, i) => `a${i}.com`))).toBeUndefined()
  })
})

describe('replacing sign-ins', () => {
  test('makes the sites match the file and leaves other sites alone', async () => {
    const stale = cookie({ name: 'stale', domain: 'stripe.com' })
    const changed = cookie({ value: 'old' })
    const store = fakeCookieStore([stale, changed, other])
    const wanted = [cookie({ expires: 4_000_000_000 }), partitioned]

    expect(await replace({ store, cookies: wanted })).toEqual({ ok: true })

    expect(sorted(store.values())).toEqual(sorted([...wanted, other]))
    expect(store.pages.every((page) => page.destroyed && !page.attached)).toBe(true)
  })

  test('tells apart host and domain cookies, paths and partitions', async () => {
    const held = [
      cookie({ domain: 'stripe.com' }),
      cookie({ domain: '.stripe.com' }),
      cookie({ domain: '.stripe.com', path: '/a' }),
      partitioned,
    ]
    const store = fakeCookieStore(held)

    await replace({ store, cookies: [held[1]] })

    expect(store.values()).toEqual([held[1]])
  })

  test('drops cookies that expired since the copy', async () => {
    const store = fakeCookieStore()
    const expired = cookie({ name: 'gone', expires: 1000 })

    expect(await replace({ store, cookies: [expired, cookie()] })).toEqual({ ok: true })

    expect(store.values()).toEqual([cookie()])
  })

  test('removes every cookie of a site the file holds none for', async () => {
    const store = fakeCookieStore([cookie(), partitioned, other])

    await replace({ store, cookies: [] })

    expect(store.values()).toEqual([other])
  })

  test.each([
    ['refuses the batch', { reject: (cookies) => cookies.some((c) => c.name === 'bad') }],
    ['silently drops a cookie', { drop: (c) => c.name === 'bad' }],
  ])('restores what was there when the browser %s', async (_label, faults) => {
    const before = [cookie({ value: 'before' }), cookie({ name: 'keep' }), partitioned, other]
    const store = fakeCookieStore(before, faults)

    const replaced = await replace({
      store,
      cookies: [cookie({ value: 'after' }), cookie({ name: 'bad' })],
    })

    expect(replaced).toMatchObject({ ok: false, left: COOKIES_LEFT.Restored })
    expect(sorted(store.values())).toEqual(sorted(before))
  })

  test('says when what was there could not be restored', async () => {
    const removed = cookie({ name: 'stale', value: 'before' })
    const store = fakeCookieStore([removed], { reject: () => true })

    const replaced = await replace({ store, cookies: [cookie()] })

    expect(replaced).toMatchObject({ ok: false, left: COOKIES_LEFT.Mixed })
  })
})
