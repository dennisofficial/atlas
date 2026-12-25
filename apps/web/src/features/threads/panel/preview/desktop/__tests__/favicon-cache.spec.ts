import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'

import {
  FAVICON_CACHE_KEY,
  FAVICON_CACHE_LIMIT,
  FAVICON_CACHE_MAX_LENGTH,
  faviconOf,
  rememberFavicon,
  resetFaviconCache,
} from '../favicon-cache'

const PAGE = 'https://example.com/a'
const ICON = 'data:image/png;base64,AAAA'
const OTHER_ICON = 'data:image/png;base64,BBBB'

const cached = (url: string) => faviconOf({ url, native: undefined })

beforeAll(() => registerDom())

beforeEach(() => {
  window.localStorage.clear()
  resetFaviconCache()
})

afterAll(() => unregisterDom())

describe('the favicon of a browser tab', () => {
  it('comes from the live page', () => {
    expect(faviconOf({ url: PAGE, native: { url: PAGE, favicon: ICON } })).toBe(ICON)
  })

  it('survives an app restart for every page of the site', () => {
    rememberFavicon({ url: PAGE, favicon: ICON })
    resetFaviconCache()
    expect(cached('https://example.com/b')).toBe(ICON)
    expect(cached('https://other.example/')).toBeUndefined()
  })

  it('never shows the icon of the page the tab is leaving', () => {
    const native = { url: PAGE, favicon: ICON }
    expect(faviconOf({ url: 'https://other.example/', native })).toBeUndefined()
    expect(faviconOf({ url: 'atlas://new-tab', native })).toBeUndefined()
  })

  it('prefers the live icon over the remembered one', () => {
    rememberFavicon({ url: PAGE, favicon: OTHER_ICON })
    expect(faviconOf({ url: PAGE, native: { url: PAGE, favicon: ICON } })).toBe(ICON)
    expect(faviconOf({ url: PAGE, native: { url: PAGE, favicon: null } })).toBe(OTHER_ICON)
  })

  it('remembers a bounded number of small icons', () => {
    rememberFavicon({ url: PAGE, favicon: 'x'.repeat(FAVICON_CACHE_MAX_LENGTH + 1) })
    expect(cached(PAGE)).toBeUndefined()
    for (let site = 0; site <= FAVICON_CACHE_LIMIT; site += 1) {
      rememberFavicon({ url: `https://site-${site}.example/`, favicon: ICON })
    }
    expect(cached('https://site-0.example/')).toBeUndefined()
    expect(cached(`https://site-${FAVICON_CACHE_LIMIT}.example/`)).toBe(ICON)
  })

  it('starts empty when the stored icons cannot be read', () => {
    window.localStorage.setItem(FAVICON_CACHE_KEY, '{broken')
    expect(cached(PAGE)).toBeUndefined()
  })
})
