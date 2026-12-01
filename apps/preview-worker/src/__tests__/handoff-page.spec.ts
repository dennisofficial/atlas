import { describe, expect, it } from 'bun:test'

import { handoffPage } from '../handoff-page'

const LINK = 'atlas://preview-callback/api/auth/callback/google?code=c&state=s%2F1'
const LINK_IN_HTML = LINK.replaceAll('&', '&amp;')

function open(link: string) {
  const page = handoffPage(link)
  const script = page.slice(page.indexOf('<script>') + '<script>'.length, page.indexOf('</script>'))
  const navigations: string[] = []
  const closes: string[] = []
  const timers: Array<() => void> = []
  const browser = {
    location: {
      get href() {
        return navigations.at(-1) ?? ''
      },
      set href(value: string) {
        navigations.push(value)
      },
    },
    close: () => {
      closes.push('close')
    },
  }
  const schedule = (callback: () => void) => {
    timers.push(callback)
    return timers.length
  }
  new Function('window', 'setTimeout', script)(browser, schedule)
  for (const timer of timers) timer()
  return { page, script, navigations, closes, timers }
}

describe('Mac app handoff page', () => {
  it('opens the atlas deep link before the visitor acts', () => {
    expect(open(LINK).navigations).toEqual([LINK])
  })

  it('stays open so the browser can ask before it leaves for Atlas', () => {
    const { closes, timers } = open(LINK)
    expect(timers).toHaveLength(0)
    expect(closes).toEqual([])
  })

  it('offers an explicit link that retries the same deep link', () => {
    const { page } = open(LINK)
    expect(page).toContain(`<a href="${LINK_IN_HTML}">Open Atlas</a>`)
    expect(page).toContain('<h1>Return to Atlas</h1>')
    expect(page).toContain(
      'Choose Open Atlas in your browser to finish signing in. You can close this tab afterward.',
    )
  })

  it('keeps a link that would break out of the script inert', () => {
    const link = 'atlas://preview-callback/cb?state=%22%3C%2Fscript%3E%3Cscript%3Ealert(1)'
    const { page, script, navigations } = open(link)
    expect(script).not.toContain('</script>')
    expect(page.match(/<\/script>/g)).toHaveLength(1)
    expect(navigations).toEqual([link])
    expect(page).toContain(`<a href="${link.replaceAll('&', '&amp;')}">Open Atlas</a>`)
  })
})
