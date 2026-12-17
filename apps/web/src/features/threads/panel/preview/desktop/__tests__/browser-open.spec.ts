import { describe, expect, it } from 'bun:test'

import {
  NEW_TAB_URL,
  activeTabOf,
  currentUrlOf,
  freshBrowser,
} from '@/features/threads/data/preview-browser/browser-model'
import { openUrlIn } from '@/features/threads/data/preview-browser/open-in-browser'

import { browserOpenIn, answersOffScreen, openIsStale, opensInSession } from '../browser-open'

const URL_A = 'https://3000-abcdefghij.byatlas.dev/'

describe('browserOpenIn', () => {
  it('reuses an empty active tab and answers the tab it lands on', () => {
    const opened = browserOpenIn({ state: freshBrowser(), url: URL_A })

    expect(opened.tabId).toBe('tab-1')
    expect(opened.state.tabs).toHaveLength(1)
    expect(currentUrlOf(activeTabOf(opened.state)!)).toBe(URL_A)
    expect(activeTabOf(opened.state)?.history).toEqual([NEW_TAB_URL, URL_A])
  })

  it('opens a new tab when the active one already shows a page', () => {
    const first = openUrlIn({ state: freshBrowser(), url: URL_A })
    const opened = browserOpenIn({ state: first, url: `${URL_A}x` })

    expect(opened.tabId).toBe('tab-2')
    expect(opened.state.tabs).toHaveLength(2)
    expect(opened.state.activeId).toBe('tab-2')
    expect(currentUrlOf(activeTabOf(opened.state)!)).toBe(`${URL_A}x`)
  })
})

describe('opensInSession', () => {
  const request = { requestId: 'open-1', sessionId: 'session-1', url: URL_A }

  it('answers only for the session it names', () => {
    expect(opensInSession({ request, sessionId: 'session-1' })).toBe(true)
    expect(opensInSession({ request, sessionId: 'session-2' })).toBe(false)
  })
})

describe('answersOffScreen', () => {
  const request = { requestId: 'open-1', sessionId: 'session-1', url: URL_A }

  it('answers every request that is not the session on screen', () => {
    expect(answersOffScreen({ request, sessionId: 'session-1' })).toBe(false)
    expect(answersOffScreen({ request, sessionId: 'session-2' })).toBe(true)
    expect(answersOffScreen({ request, sessionId: undefined })).toBe(true)
  })
})

describe('openIsStale', () => {
  const request = { requestId: 'open-1', sessionId: 'session-1', url: URL_A, sentAt: 1000 }

  it('acts on a request the app is still waiting for', () => {
    expect(openIsStale({ request, now: 1000 })).toBe(false)
    expect(openIsStale({ request, now: 3500 })).toBe(false)
  })

  it('ignores a request the app has already opened in the background', () => {
    expect(openIsStale({ request, now: 3501 })).toBe(true)
    expect(openIsStale({ request, now: 9000 })).toBe(true)
  })

  it('acts on a request that carries no send time', () => {
    const untimed = { requestId: 'open-1', sessionId: 'session-1', url: URL_A }
    expect(openIsStale({ request: untimed, now: 9000 })).toBe(false)
  })
})
