import { describe, expect, test } from 'bun:test'

import { createBrowserLibrary } from '../browser-library.js'
import { fakeContents, navigate, silent } from './browser-library-fixture.js'

const SITE = 'https://example.com/a'
const OTHER = 'https://example.com/b'

describe('bookmarks', () => {
  test('bookmarks a page newest first', () => {
    const library = silent()
    library.action({ kind: 'bookmark', url: SITE, title: 'A' })
    library.action({ kind: 'bookmark', url: OTHER, title: 'B' })

    expect(library.snapshot().bookmarks.map((entry) => entry.url)).toEqual([OTHER, SITE])
  })

  test('replaces a bookmark instead of duplicating it', () => {
    const library = silent()
    library.action({ kind: 'bookmark', url: SITE, title: 'A' })
    library.action({ kind: 'bookmark', url: OTHER, title: 'B' })
    library.action({ kind: 'bookmark', url: SITE, title: 'A again' })

    expect(library.snapshot().bookmarks).toEqual([
      expect.objectContaining({ url: SITE, title: 'A again' }),
      expect.objectContaining({ url: OTHER, title: 'B' }),
    ])
  })

  test('stores a bookmark address without its callback token', () => {
    const library = silent()
    library.action({ kind: 'bookmark', url: 'https://app.example/cb?code=abc', title: 'Cb' })

    expect(library.snapshot().bookmarks[0].url).toBe('https://app.example/cb')
  })

  test('unbookmarks by address', () => {
    const library = silent()
    library.action({ kind: 'bookmark', url: SITE, title: 'A' })

    expect(library.action({ kind: 'unbookmark', url: SITE })).toBe(true)
    expect(library.snapshot().bookmarks).toEqual([])
  })

  test('reports an unbookmark of an address that was never bookmarked', () => {
    const library = silent()

    expect(library.action({ kind: 'unbookmark', url: SITE })).toBe(false)
  })
})

describe('forget', () => {
  test('drops the visits but keeps a bookmark of the same address', () => {
    const library = silent()
    const contents = fakeContents()
    library.track(contents)
    navigate({ contents, url: SITE, title: 'A' })
    navigate({ contents, url: OTHER, title: 'B' })
    library.action({ kind: 'bookmark', url: SITE, title: 'A' })

    expect(library.action({ kind: 'forget', url: SITE })).toBe(true)
    const { bookmarks, history } = library.snapshot()
    expect(bookmarks.map((entry) => entry.url)).toEqual([SITE])
    expect(history.map((entry) => entry.url)).toEqual([OTHER])
  })

  test('reports an address with no visits', () => {
    const library = silent()
    library.action({ kind: 'bookmark', url: SITE, title: 'A' })

    expect(library.action({ kind: 'forget', url: SITE })).toBe(false)
  })
})

describe('clearHistory', () => {
  test('clears history but keeps bookmarks', () => {
    const library = silent()
    const contents = fakeContents()
    library.track(contents)
    navigate({ contents, url: SITE })
    navigate({ contents, url: OTHER })
    library.action({ kind: 'bookmark', url: SITE, title: 'A' })

    expect(library.action({ kind: 'clearHistory' })).toBe(true)
    expect(library.snapshot()).toEqual({
      bookmarks: [expect.objectContaining({ url: SITE })],
      history: [],
    })
  })
})

describe('action', () => {
  test('notifies on each mutation', () => {
    let calls = 0
    const library = createBrowserLibrary({ changed: () => (calls += 1) })
    library.action({ kind: 'bookmark', url: SITE, title: 'A' })
    library.action({ kind: 'unbookmark', url: SITE })
    library.action({ kind: 'unbookmark', url: SITE })
    library.action({ kind: 'clearHistory' })

    expect(calls).toBe(2)
  })

  test('rejects an unknown action kind', () => {
    const library = silent()

    expect(() => library.action({ kind: 'download', url: SITE })).toThrow()
    expect(() => library.action({})).toThrow()
    expect(() => library.action(null)).toThrow()
  })

  test('rejects a bookmark without a navigable address', () => {
    const library = silent()

    expect(() => library.action({ kind: 'bookmark', url: 'file:///etc/hosts' })).toThrow()
    expect(() => library.action({ kind: 'bookmark' })).toThrow()
  })
})

describe('snapshot', () => {
  test('returns a copy that cannot change the library', () => {
    const library = silent()
    library.action({ kind: 'bookmark', url: SITE, title: 'A' })
    const snapshot = library.snapshot()
    snapshot.bookmarks[0].title = 'changed'
    snapshot.bookmarks.push({ url: OTHER, title: 'B', at: Date.now() })

    expect(library.snapshot().bookmarks).toEqual([expect.objectContaining({ title: 'A' })])
  })

  test('restores from an initial snapshot, newest first and deduplicated', () => {
    const library = createBrowserLibrary({
      initial: {
        bookmarks: [
          { url: SITE, title: 'old', at: 1 },
          { url: SITE, title: 'new', at: 5 },
          { url: 'file:///etc/hosts', title: 'bad', at: 2 },
        ],
        history: [
          { url: SITE, title: 'A', at: 1 },
          { url: OTHER, title: 'B', at: 3 },
        ],
      },
    })

    expect(library.snapshot()).toEqual({
      bookmarks: [{ url: SITE, title: 'new', at: 5 }],
      history: [
        { url: OTHER, title: 'B', at: 3 },
        { url: SITE, title: 'A', at: 1 },
      ],
    })
  })

  test('keeps every bookmark on restart, never truncating the list', () => {
    const bookmarks = Array.from({ length: 1005 }, (_, index) => ({
      url: `https://example.com/${index}`,
      title: String(index),
      at: index,
    }))

    const library = createBrowserLibrary({ initial: { bookmarks } })

    expect(library.snapshot().bookmarks).toHaveLength(1005)
  })
})
