import { describe, expect, test } from 'bun:test'

import {
  SIGN_IN_MAX_SITES,
  browserInputSchema,
  browserRequestSchema,
  browserResultSchema,
  isHostInSites,
  signInFileSchema,
  signInSiteSchema,
} from '../mac-link'

const cookie = {
  name: '__Host-session',
  value: 'secret',
  domain: 'dashboard.stripe.com',
  path: '/',
  httpOnly: true,
  secure: true,
  sameSite: 'Lax',
  priority: 'Medium',
  sourceScheme: 'Secure',
  sourcePort: 443,
}

const file = {
  version: 1,
  copiedAt: '2027-01-01T00:00:00.000Z',
  profileId: 'default',
  sites: ['stripe.com'],
  cookies: [cookie],
}

const copy = { action: 'copySignIns', sites: ['stripe.com'], path: 'signins.json' }
const apply = { action: 'applySignIns', path: 'signins.json' }

describe('sign-in sites', () => {
  test('trims and lowercases a host name', () => {
    expect(signInSiteSchema.parse(' Dashboard.Stripe.com ')).toBe('dashboard.stripe.com')
  })

  test.each([
    '',
    'com',
    'localhost',
    '127.0.0.1',
    '10.0.0.1',
    '[::1]',
    '::1',
    'https://stripe.com',
    'stripe.com/login',
    'stripe.com:443',
    '.stripe.com',
    'stripe.com.',
    '*.stripe.com',
    'stripe .com',
  ])('refuses %p', (site) => {
    expect(signInSiteSchema.safeParse(site).success).toBe(false)
  })

  test('matches a site and its subdomains at a dot boundary only', () => {
    const sites = ['stripe.com']
    for (const host of ['stripe.com', '.stripe.com', 'Dashboard.Stripe.com', '.a.b.stripe.com'])
      expect(isHostInSites({ host, sites })).toBe(true)
    for (const host of ['notstripe.com', '.notstripe.com', 'stripe.com.evil.test', 'com', 'stripe'])
      expect(isHostInSites({ host, sites })).toBe(false)
  })
})

describe('sign-in actions', () => {
  test('take sites and a path, and no tab', () => {
    expect(browserInputSchema.parse(copy)).toMatchObject(copy)
    expect(browserInputSchema.parse(apply)).toMatchObject(apply)
  })

  test.each([
    { action: 'copySignIns', path: 'a.json' },
    { action: 'copySignIns', sites: ['stripe.com'] },
    { action: 'copySignIns', sites: [], path: 'a.json' },
    { ...copy, sites: Array.from({ length: SIGN_IN_MAX_SITES + 1 }, (_, i) => `a${i}.com`) },
    { ...copy, tabId: 'one' },
    { action: 'applySignIns' },
    { ...apply, sites: ['stripe.com'] },
    { ...apply, tabId: 'one' },
    { action: 'click', tabId: 'one', ref: 'e1', path: 'a.json' },
    { action: 'batch', tabId: 'one', steps: [copy] },
    { action: 'batch', tabId: 'one', steps: [apply] },
    { action: 'batch', tabId: 'one', steps: [{ action: 'copySignIns' }] },
    { action: 'batch', tabId: 'one', steps: [{ action: 'applySignIns' }] },
  ])('refuses %p', (input) => {
    expect(browserInputSchema.safeParse(input).success).toBe(false)
  })
})

describe('sign-in file', () => {
  test('round trips through the request and the result', () => {
    const partitioned = {
      ...cookie,
      name: 'chip',
      domain: '.stripe.com',
      expires: 4_000_000_000.5,
      partitionKey: { topLevelSite: 'https://shop.com', hasCrossSiteAncestor: true },
    }
    const signIns = { ...file, cookies: [cookie, partitioned] }
    expect<unknown>(signInFileSchema.parse(signIns)).toEqual(signIns)
    const request = { sessionId: 's', callId: 'c', input: apply, signIns }
    expect<unknown>(browserRequestSchema.parse(request).signIns).toEqual(signIns)
    const result = { ok: true, message: 'Copied', signIns }
    expect<unknown>(browserResultSchema.parse(result).signIns).toEqual(signIns)
  })

  test.each([
    { ...file, version: 2 },
    { ...file, sites: [] },
    { ...file, sites: ['com'] },
    { ...file, copiedAt: 'today' },
    { ...file, extra: true },
    { ...file, cookies: [{ ...cookie, domain: 'notstripe.com' }] },
    { ...file, cookies: [{ ...cookie, domain: '.com' }] },
    { ...file, cookies: [{ ...cookie, session: true }] },
    { ...file, cookies: [{ ...cookie, expires: -1 }] },
  ])('refuses a bad file', (candidate) => {
    expect(signInFileSchema.safeParse(candidate).success).toBe(false)
  })

  test('keeps cookie values out of its validation errors', () => {
    const result = signInFileSchema.safeParse({
      ...file,
      cookies: [
        { ...cookie, value: 'top-secret', domain: 'evil.test' },
        { ...cookie, value: 'top-secret', priority: 'top-secret' },
      ],
    })
    expect(result.success).toBe(false)
    expect(JSON.stringify(result.error?.issues)).not.toContain('top-secret')
  })
})
