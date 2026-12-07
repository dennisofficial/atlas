import { describe, expect, it } from 'bun:test'

import { EStreamBrowser, streamBrowserOf } from '../browser'

describe('streamBrowserOf', () => {
  it('classifies the browsers the operator uses', () => {
    expect(
      streamBrowserOf(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
      ),
    ).toBe(EStreamBrowser.SafariIos)
    expect(
      streamBrowserOf(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
      ),
    ).toBe(EStreamBrowser.Safari)
    expect(
      streamBrowserOf(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
      ),
    ).toBe(EStreamBrowser.Chrome)
    expect(
      streamBrowserOf('Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0'),
    ).toBe(EStreamBrowser.Firefox)
    expect(
      streamBrowserOf(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
      ),
    ).toBe(EStreamBrowser.Edge)
    expect(streamBrowserOf(undefined)).toBe(EStreamBrowser.Other)
    expect(streamBrowserOf('curl/8.0')).toBe(EStreamBrowser.Other)
  })
})
