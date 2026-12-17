import { describe, expect, test } from 'bun:test'

import { createBrowserLibrary, storedUrl } from '../browser-library.js'
import {
  fakeContents,
  navigate,
  navigateInPage,
  retitle,
  silent,
} from './browser-library-fixture.js'

const SITE = 'https://example.com/a'
const OTHER = 'https://example.com/b'

describe('track', () => {
  test('records a committed navigation newest first', () => {
    const library = silent()
    const contents = fakeContents()
    library.track(contents)
    navigate({ contents, url: SITE, title: 'A' })
    navigate({ contents, url: OTHER, title: 'B' })

    expect(library.snapshot().history.map((entry) => entry.url)).toEqual([OTHER, SITE])
  })

  test('stamps each entry with the visit time', () => {
    const library = silent()
    const contents = fakeContents()
    library.track(contents)
    const before = Date.now()
    navigate({ contents, url: SITE })
    const [entry] = library.snapshot().history

    expect(entry.at).toBeGreaterThanOrEqual(before)
    expect(entry.at).toBeLessThanOrEqual(Date.now())
  })

  test('records in-page navigations of the main frame only', () => {
    const library = silent()
    const contents = fakeContents()
    library.track(contents)
    navigate({ contents, url: SITE })
    navigateInPage({ contents, url: `${SITE}#one` })
    navigateInPage({ contents, url: `${SITE}#frame`, isMainFrame: false })

    expect(library.snapshot().history.map((entry) => entry.url)).toEqual([`${SITE}#one`, SITE])
  })

  test('keeps the title current through page-title-updated', () => {
    const library = silent()
    const contents = fakeContents()
    library.track(contents)
    navigate({ contents, url: SITE, title: 'loading' })
    retitle({ contents, title: 'Example Domain' })

    expect(library.snapshot().history[0]).toMatchObject({ url: SITE, title: 'Example Domain' })
  })

  test('takes the document title for an in-page navigation', () => {
    const library = silent()
    const contents = fakeContents()
    library.track(contents)
    navigate({ contents, url: SITE, title: 'Inbox' })
    navigateInPage({ contents, url: `${SITE}/mail` })

    expect(library.snapshot().history[0]).toMatchObject({ url: `${SITE}/mail`, title: 'Inbox' })
  })

  test('notifies once per recorded change and not for a repeated title', () => {
    let calls = 0
    const library = createBrowserLibrary({ changed: () => (calls += 1) })
    const contents = fakeContents()
    library.track(contents)
    navigate({ contents, url: SITE, title: 'A' })
    retitle({ contents, title: 'A' })
    retitle({ contents, title: 'B' })

    expect(calls).toBe(2)
  })

  test('skips schemes a library never stores', () => {
    const library = silent()
    const contents = fakeContents()
    library.track(contents)
    for (const url of [
      'data:text/html,<p>hi</p>',
      'blob:https://example.com/uuid',
      'file:///etc/hosts',
      'javascript:void(0)',
      'about:blank',
      'chrome://settings',
      'not a url',
    ])
      navigate({ contents, url })

    expect(library.snapshot().history).toEqual([])
  })

  test('picks up the page a contents already shows', () => {
    const library = silent()
    const contents = fakeContents({ url: SITE, title: 'Example Domain' })
    library.track(contents)

    expect(library.snapshot().history).toEqual([
      expect.objectContaining({ url: SITE, title: 'Example Domain' }),
    ])
  })

  test('attaches one listener set per contents', () => {
    const library = silent()
    const contents = fakeContents()
    library.track(contents)
    library.track(contents)

    expect(contents.listenersOf('did-navigate')).toHaveLength(1)
  })

  test('stops recording once detached', () => {
    const library = silent()
    const contents = fakeContents()
    const detach = library.track(contents)
    detach()
    navigate({ contents, url: SITE })

    expect(library.snapshot().history).toEqual([])
  })

  test('detaches on destroyed without throwing', () => {
    const library = silent()
    const contents = fakeContents()
    library.track(contents)
    contents.removeListener = () => {
      throw new Error('Object has been destroyed')
    }

    expect(() => contents.emit('destroyed')).not.toThrow()
  })
})

describe('sensitive addresses', () => {
  test('drops a callback code and state', () => {
    expect(storedUrl('https://app.example/callback?code=abc&state=xyz&next=/home')).toBe(
      'https://app.example/callback?next=%2Fhome',
    )
  })

  test('drops a token in the fragment', () => {
    expect(storedUrl('https://app.example/#access_token=abc&token_type=bearer')).toBe(
      'https://app.example/#token_type=bearer',
    )
  })

  test('keeps a plain fragment route', () => {
    expect(storedUrl('https://app.example/#/settings')).toBe('https://app.example/#/settings')
  })

  test('strips a token from a fragment route and keeps the route', () => {
    expect(storedUrl('https://app.example/#/callback?code=abc&tab=2')).toBe(
      'https://app.example/#/callback?tab=2',
    )
  })

  test('keeps a fragment route encoding verbatim while stripping its token', () => {
    expect(storedUrl('https://app.example/#/a%20b?token=x&tab=2')).toBe(
      'https://app.example/#/a%20b?tab=2',
    )
  })

  test('strips credentials from the authority', () => {
    expect(storedUrl('https://user:pass@example.com/a')).toBe('https://example.com/a')
  })

  test('refuses to record a callback with only a code', () => {
    const library = silent()
    const contents = fakeContents()
    library.track(contents)
    navigate({ contents, url: 'https://app.example/callback?code=abc' })

    expect(library.snapshot().history[0].url).toBe('https://app.example/callback')
  })
})

describe('title fallback from the address', () => {
  test('scrubs credentials and tokens out of a title that is the address', () => {
    const library = silent()
    const contents = fakeContents()
    library.track(contents)
    navigate({
      contents,
      url: 'https://example.com/a?token=abc',
      title: 'https://example.com/a?token=abc',
    })

    expect(library.snapshot().history[0]).toMatchObject({
      url: 'https://example.com/a',
      title: 'https://example.com/a',
    })
  })

  test('leaves a real page title untouched', () => {
    const library = silent()
    const contents = fakeContents()
    library.track(contents)
    navigate({ contents, url: SITE, title: 'Example Domain' })

    expect(library.snapshot().history[0].title).toBe('Example Domain')
  })
})

describe('history bound', () => {
  test('keeps the newest entries and drops the oldest', () => {
    const library = silent()
    const contents = fakeContents()
    library.track(contents)
    for (let index = 0; index < 1005; index += 1)
      navigate({ contents, url: `https://example.com/${index}` })
    const history = library.snapshot().history

    expect(history).toHaveLength(1000)
    expect(history[0].url).toBe('https://example.com/1004')
    expect(history.at(-1).url).toBe('https://example.com/5')
  })
})
