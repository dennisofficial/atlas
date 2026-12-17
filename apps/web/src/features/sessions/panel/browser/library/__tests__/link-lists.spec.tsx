import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import type { ReactElement } from 'react'
import type { Root } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import type { BrowserLink, ProfileAction } from '../../profile-types'
import { BookmarkList, HistoryList } from '../lists'
import { byLabel, byText, click, controlsOf, mount, typeInto, unmount } from './harness'

const linkOf = (over: Partial<BrowserLink> = {}): BrowserLink => ({
  url: 'https://example.com/docs',
  title: 'Docs',
  at: 1,
  ...over,
})

let root: Root | undefined
let host: HTMLElement
let actions: ProfileAction[] = []

const render = async (element: ReactElement) => {
  const mounted = await mount(element)
  root = mounted.root
  host = mounted.host
}

const bookmarks = (list: BrowserLink[], busy = false) => {
  actions = []
  return controlsOf({ bookmarks: list, busy }, actions)
}

const history = (list: BrowserLink[], busy = false) => {
  actions = []
  return controlsOf({ history: list, busy }, actions)
}

beforeAll(() => {
  registerDom()
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
})

afterAll(async () => unregisterDom())

beforeEach(() => {
  document.body.replaceChildren()
})

afterEach(async () => {
  if (root !== undefined) await unmount(root)
  root = undefined
})

describe('the bookmarks list', () => {
  it('opens a bookmark through navigation', async () => {
    const opened: string[] = []
    await render(
      <BookmarkList
        controls={bookmarks([linkOf()])}
        onNavigate={(url) => opened.push(url)}
        address=""
      />,
    )
    await click(byText(host, 'Docs'))
    expect(opened).toEqual(['https://example.com/docs'])
  })

  it('removes a bookmark', async () => {
    await render(
      <BookmarkList controls={bookmarks([linkOf()])} onNavigate={() => undefined} address="" />,
    )
    await click(byLabel(host, 'Remove bookmark Docs'))
    expect(actions).toEqual([{ kind: 'unbookmark', url: 'https://example.com/docs' }])
  })

  it('filters by title and by address', async () => {
    await render(
      <BookmarkList
        controls={bookmarks([
          linkOf({ url: 'https://example.com/docs', title: 'Docs' }),
          linkOf({ url: 'https://other.test/notes', title: 'Notes' }),
        ])}
        onNavigate={() => undefined}
        address=""
      />,
    )
    await typeInto(host.querySelector<HTMLInputElement>('[aria-label="Search bookmarks"]'), 'other')
    expect(host.textContent).toContain('Notes')
    expect(host.textContent).toContain('https://other.test/notes')
    expect(host.textContent).not.toContain('https://example.com/docs')
  })

  it('says when no bookmark matches the search', async () => {
    await render(
      <BookmarkList controls={bookmarks([linkOf()])} onNavigate={() => undefined} address="" />,
    )
    await typeInto(host.querySelector<HTMLInputElement>('[aria-label="Search bookmarks"]'), 'zzz')
    expect(host.textContent).toContain('No bookmarks match')
  })

  it('teaches the empty state', async () => {
    await render(<BookmarkList controls={bookmarks([])} onNavigate={() => undefined} address="" />)
    expect(host.textContent).toContain('No bookmarks yet')
  })
})

describe('the history list', () => {
  it('opens an entry and forgets another', async () => {
    const opened: string[] = []
    await render(
      <HistoryList
        controls={history([linkOf()])}
        onNavigate={(url) => opened.push(url)}
        address=""
      />,
    )
    await click(byText(host, 'Docs'))
    await click(byLabel(host, 'Remove Docs from history'))
    expect(opened).toEqual(['https://example.com/docs'])
    expect(actions).toEqual([{ kind: 'forget', url: 'https://example.com/docs' }])
  })

  it('asks before clearing the whole history', async () => {
    await render(
      <HistoryList controls={history([linkOf()])} onNavigate={() => undefined} address="" />,
    )
    await click(byText(host, 'Clear'))
    expect(actions).toEqual([])
    await click(byText(host, 'Clear all'))
    expect(actions).toEqual([{ kind: 'clearHistory' }])
  })

  it('lets a clear be cancelled', async () => {
    await render(
      <HistoryList controls={history([linkOf()])} onNavigate={() => undefined} address="" />,
    )
    await click(byText(host, 'Clear'))
    await click(byText(host, 'Cancel'))
    expect(byText(host, 'Clear all')).toBeUndefined()
    expect(actions).toEqual([])
  })

  it('filters the visited addresses', async () => {
    await render(
      <HistoryList
        controls={history([
          linkOf({ url: 'https://example.com/docs', title: 'Docs' }),
          linkOf({ url: 'https://other.test/notes', title: 'Notes' }),
        ])}
        onNavigate={() => undefined}
        address=""
      />,
    )
    await typeInto(host.querySelector<HTMLInputElement>('[aria-label="Search history"]'), 'docs')
    expect(host.textContent).toContain('Docs')
    expect(host.textContent).not.toContain('Notes')
  })

  it('teaches the empty state', async () => {
    await render(<HistoryList controls={history([])} onNavigate={() => undefined} address="" />)
    expect(host.textContent).toContain('No history yet')
  })
})
