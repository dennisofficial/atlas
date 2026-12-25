import { describe, expect, test } from 'bun:test'

import { lastStateOf, RECT, registryWith, statesOf, URL_A, URL_B } from './pane-fixture.js'

const PNG = 'https://example.com/icon.png'
const ICO = 'https://example.com/favicon.ico'

const imageOf = ({ body = 'png', type = 'image/png', status = 200 } = {}) =>
  new Response(body, { status, headers: { 'content-type': type } })

const dataUrlOf = ({ body = 'png', type = 'image/png' } = {}) =>
  `data:${type};base64,${Buffer.from(body).toString('base64')}`

const settle = () => new Promise((resolve) => setTimeout(resolve, 5))

const start = (answers = {}) => {
  const events = []
  const fetched = []
  const { registry, at } = registryWith(undefined, { emit: (event) => events.push(event) })
  registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
  const page = at('a')
  page.contents.session = {
    fetch: async (url, options) => {
      fetched.push({ url, credentials: options.credentials })
      const answer = answers[url]
      if (answer === undefined) throw new Error('ERR_FAILED')
      return answer()
    },
  }
  const navigate = (url) => {
    page.url = url
    page.handlers['did-navigate']({}, url)
  }
  const announce = async (urls) => {
    page.handlers['page-favicon-updated']({}, urls)
    await settle()
  }
  navigate(URL_A)
  return { events, fetched, navigate, announce, faviconNow: () => lastStateOf(events, 'a').favicon }
}

describe('a native pane reports the favicon of its page', () => {
  test('reports none until the page names one', () => {
    expect(start().faviconNow()).toBeNull()
  })

  test('reads the icon with the sign-in of the page and sends the image itself', async () => {
    const { announce, faviconNow, fetched } = start({ [PNG]: () => imageOf() })
    await announce([PNG])
    expect(faviconNow()).toBe(dataUrlOf())
    expect(fetched).toEqual([{ url: PNG, credentials: 'include' }])
  })

  test('falls through to the next icon when one is missing or is not an image', async () => {
    const { announce, faviconNow } = start({
      [PNG]: () => imageOf({ status: 404 }),
      'https://example.com/spa.png': () => imageOf({ type: 'text/html; charset=utf-8' }),
      [ICO]: () => imageOf({ type: 'application/octet-stream' }),
    })
    await announce([PNG, 'https://example.com/spa.png', 'https://example.com/gone.png', ICO])
    expect(faviconNow()).toBe(dataUrlOf({ type: 'image/x-icon' }))
  })

  test('passes an inline image through and refuses other schemes', async () => {
    const inline = 'data:image/svg+xml,<svg/>'
    const { announce, faviconNow, fetched } = start()
    await announce(['file:///etc/passwd', 'data:text/html,hi', inline])
    expect(faviconNow()).toBe(inline)
    expect(fetched).toEqual([])
  })

  test('refuses an image too large for a tab', async () => {
    const { announce, faviconNow } = start({
      [PNG]: () => imageOf({ body: 'x'.repeat(256 * 1024 + 1) }),
    })
    await announce([PNG])
    expect(faviconNow()).toBeNull()
  })

  test('keeps the icon within a site and drops it on the way to another', async () => {
    const { announce, faviconNow, navigate } = start({ [PNG]: () => imageOf() })
    await announce([PNG])
    navigate(URL_B)
    expect(faviconNow()).toBe(dataUrlOf())
    navigate('https://other.example/')
    expect(faviconNow()).toBeNull()
  })

  test('ignores an icon that arrives after the page moved on', async () => {
    let answer
    const { announce, faviconNow, navigate } = start({
      [PNG]: () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    })
    await announce([PNG])
    navigate('https://other.example/')
    answer(imageOf())
    await settle()
    expect(faviconNow()).toBeNull()
  })

  test('says nothing when the icon did not change', async () => {
    const { announce, events } = start({ [PNG]: () => imageOf() })
    await announce([PNG])
    const before = statesOf(events).length
    await announce([PNG])
    expect(statesOf(events)).toHaveLength(before)
  })
})
