import { describe, expect, it } from 'bun:test'
import {
  browserInputSchema,
  EBrowserAction,
  EBrowserPlace,
  isPrivateAddress,
} from '@dltech/atlas-protocol/mac-link'

import { browserRouteOf, EBrowserRoute } from '../browser-place'

const routeOf = (input: Record<string, unknown>): EBrowserRoute =>
  browserRouteOf(browserInputSchema.parse(input))

const openRouteOf = (url: string, place?: EBrowserPlace): EBrowserRoute =>
  routeOf({ action: EBrowserAction.Open, url, ...(place === undefined ? {} : { place }) })

describe('the place of a browser action', () => {
  it.each([
    'http://localhost:3000/',
    'http://LOCALHOST./',
    'http://app.localhost/',
    'http://127.0.0.1:8080/',
    'http://127.1/',
    'http://0.0.0.0:3000/',
    'http://10.0.0.4/',
    'http://172.16.0.1/',
    'http://172.31.255.254/',
    'http://192.168.1.1/',
    'http://169.254.1.1/',
    'http://[::1]:5173/',
    'http://[::]/',
    'http://[fd12:3456::1]/',
    'http://[fc00::1]/',
    'http://[fe80::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[::ffff:192.168.0.2]/',
  ])('counts %s as an address of this pod or its network', (url) => {
    expect(isPrivateAddress(url)).toBe(true)
    expect(openRouteOf(url)).toBe(EBrowserRoute.Sandbox)
  })

  it.each([
    'https://example.com/',
    'https://3000-abc.byatlas.dev/',
    'https://localhost.example.com/',
    'http://172.32.0.1/',
    'http://172.15.0.1/',
    'http://100.64.0.1/',
    'http://8.8.8.8/',
    'http://printer.local/',
    'http://fdexample.com/',
    'http://[2001:db8::1]/',
    'http://[::ffff:8.8.8.8]/',
  ])('tries the Mac first for %s', (url) => {
    expect(isPrivateAddress(url)).toBe(false)
    expect(openRouteOf(url)).toBe(EBrowserRoute.MacThenSandbox)
  })

  it('does what the model asked when open names a place', () => {
    expect(openRouteOf('http://localhost:3000/', EBrowserPlace.Mac)).toBe(EBrowserRoute.Mac)
    expect(openRouteOf('https://example.com/', EBrowserPlace.Sandbox)).toBe(EBrowserRoute.Sandbox)
  })

  it('runs an action where its tab lives, whatever it asks for', () => {
    expect(routeOf({ action: 'click', tabId: 'sbx-a1b2c3', ref: 'e1' })).toBe(EBrowserRoute.Sandbox)
    expect(routeOf({ action: 'click', tabId: 'tab-3', ref: 'e1' })).toBe(EBrowserRoute.Mac)
    expect(routeOf({ action: 'navigate', tabId: 'tab-3', url: 'http://localhost:1/' })).toBe(
      EBrowserRoute.Mac,
    )
    expect(routeOf({ action: 'navigate', tabId: 'sbx-a1b2c3', url: 'https://example.com/' })).toBe(
      EBrowserRoute.Sandbox,
    )
  })

  it('asks both places for their tabs, and only the Mac for sign-ins', () => {
    expect(routeOf({ action: 'tabs' })).toBe(EBrowserRoute.Both)
    expect(routeOf({ action: 'copySignIns', sites: ['stripe.com'], path: 'a.json' })).toBe(
      EBrowserRoute.Mac,
    )
    expect(routeOf({ action: 'applySignIns', path: 'a.json' })).toBe(EBrowserRoute.Mac)
  })
})
