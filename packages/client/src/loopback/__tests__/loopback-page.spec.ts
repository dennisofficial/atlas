import { describe, expect, it } from 'bun:test'

import { EReturnResult } from '@dltech/atlas-core'

import { loopbackPageOf, type LoopbackCopy } from '../loopback-page'

const COPY: LoopbackCopy = {
  connected: 'Signed in to linear',
  failed: (reason) => (reason === undefined ? 'Could not sign in' : `Could not sign in: ${reason}`),
}

describe('the page a loopback return answers with', () => {
  it('says the sign-in worked and the tab can close', () => {
    const page = loopbackPageOf({ copy: COPY, outcome: { result: EReturnResult.Connected } })

    expect(page).toContain('Signed in to linear')
    expect(page).toContain('You can close this tab.')
  })

  it('uses the failing copy and the reason the return carried', () => {
    const page = loopbackPageOf({
      copy: COPY,
      outcome: { result: EReturnResult.Failed, reason: 'the provider refused' },
    })

    expect(page).toContain('Could not sign in: the provider refused')
    expect(page).not.toContain('Signed in to linear')
  })

  it('uses the failing copy when the return carries no reason', () => {
    const page = loopbackPageOf({ copy: COPY, outcome: { result: EReturnResult.Failed } })

    expect(page).toContain('Could not sign in')
  })

  it('escapes the copy rather than pasting markup into the page', () => {
    const page = loopbackPageOf({
      copy: { ...COPY, connected: '<b>linear</b> & "friends"' },
      outcome: { result: EReturnResult.Connected },
    })

    expect(page).toContain('&lt;b&gt;linear&lt;/b&gt; &amp; &quot;friends&quot;')
    expect(page).not.toContain('<b>linear</b>')
  })

  it('is a quiet static page with no links, scripts or middle dots', () => {
    const page = loopbackPageOf({ copy: COPY, outcome: { result: EReturnResult.Connected } })

    expect(page).not.toContain('<a')
    expect(page).not.toContain('<script')
    expect(page).not.toContain('<button')
    expect(page).not.toContain('·')
    expect(page).not.toContain('http')
  })

  it('carries the Atlas mark, the Atlas title and both colour schemes', () => {
    const page = loopbackPageOf({ copy: COPY, outcome: { result: EReturnResult.Connected } })

    expect(page).toContain('<title>Atlas</title>')
    expect(page).toContain('viewBox="0 0 512 512"')
    expect(page).toContain('fill="currentColor"')
    expect(page).toContain('<meta name="color-scheme" content="light dark">')
    expect(page).toContain('name="viewport"')
    expect(page).toContain('prefers-color-scheme:dark')
  })

  it('uses the soft graphite palette and never pure black or white', () => {
    const page = loopbackPageOf({ copy: COPY, outcome: { result: EReturnResult.Connected } })

    for (const color of ['#252525', '#eaeaea', '#828282', '#f2f2f2', '#262626', '#646464']) {
      expect(page).toContain(color)
    }
    expect(page.toLowerCase()).not.toMatch(/#(000|fff)(000|fff)?\b/)
    expect(page).not.toContain('border-left')
    expect(page).not.toContain('border-top')
  })

  it('escapes a reason on the failing page too', () => {
    const page = loopbackPageOf({
      copy: COPY,
      outcome: { result: EReturnResult.Failed, reason: '<script>x</script>' },
    })

    expect(page).not.toContain('<script')
    expect(page).toContain('&lt;script&gt;')
  })
})
