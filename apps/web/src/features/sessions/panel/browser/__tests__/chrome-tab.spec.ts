import { describe, expect, it } from 'bun:test'

import {
  activeTabOf,
  freshBrowser,
  NEW_TAB_URL,
  openTab,
  type BrowserTab,
} from '@/features/threads/data/preview-browser/browser-model'

import { tabTitleOf } from '../chrome-tab'

const PAGE = 'https://app.example.com/pentests'

const tabOn = (args: { url?: string; title?: string } = {}): BrowserTab => {
  const state = openTab({ state: freshBrowser(), url: args.url ?? PAGE })
  return { ...activeTabOf(state)!, title: args.title }
}

const visit = (title: string, url = PAGE) => ({ url, title, at: 1 })

describe('the title of a browser tab', () => {
  it('is the saved one first, then the live page, then the last visit', () => {
    const native = { url: PAGE, title: 'Live' }
    const visits = [visit('Visited')]
    expect(tabTitleOf({ tab: tabOn({ title: 'Saved' }), native, visits })).toBe('Saved')
    expect(tabTitleOf({ tab: tabOn(), native, visits })).toBe('Live')
    expect(tabTitleOf({ tab: tabOn(), native: undefined, visits })).toBe('Visited')
    expect(tabTitleOf({ tab: tabOn(), native: undefined, visits: [] })).toBe('/pentests')
  })

  it('skips a title that is only the address, saved, live or visited', () => {
    const native = { url: PAGE, title: 'app.example.com/pentests' }
    const visits = [visit(PAGE), visit('Visited')]
    expect(tabTitleOf({ tab: tabOn({ title: PAGE }), native, visits })).toBe('Visited')
  })

  it('never borrows the title of another page', () => {
    const other = 'https://app.example.com/reports'
    const native = { url: other, title: 'Reports' }
    expect(tabTitleOf({ tab: tabOn(), native, visits: [visit('Reports', other)] })).toBe(
      '/pentests',
    )
    expect(tabTitleOf({ tab: tabOn({ url: NEW_TAB_URL }), native, visits: [] })).toBe('New tab')
  })
})
