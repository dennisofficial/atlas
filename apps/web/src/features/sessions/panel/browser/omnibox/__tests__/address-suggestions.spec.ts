import { describe, expect, it } from 'bun:test'

import { EPreviewStatus, type PreviewPort } from '@dltech/atlas-ui/ai/preview-browser'

import type { BrowserLink } from '../../profile-types'
import { buildAddressSuggestions, ESuggestionKind } from '../address-suggestions'

const at = (minute: number) => Date.UTC(2026, 11, 17, 9, minute)

const bookmarks: BrowserLink[] = [
  { url: 'https://docs.example.com/guide', title: 'Atlas guide', at: at(1) },
  { url: 'https://linear.app/comp/issue/COMP-1', title: 'COMP-1 evidence', at: at(2) },
]

const history: BrowserLink[] = [
  { url: 'https://docs.example.com/guide', title: 'Atlas guide', at: at(3) },
  { url: 'https://news.example.com/', title: 'Example news', at: at(4) },
  { url: 'https://example.com/older', title: 'Older page', at: at(5) },
]

const ports: PreviewPort[] = [
  {
    id: 'service:web',
    port: 3000,
    label: 'next dev',
    url: 'https://p-3000.preview.example.dev',
    status: EPreviewStatus.Live,
  },
  {
    id: 'service:api',
    port: 8080,
    label: 'api',
    url: 'https://p-8080.preview.example.dev',
    status: EPreviewStatus.Stopped,
  },
]

const kinds = (input: string) =>
  buildAddressSuggestions({ input, bookmarks, history, ports }).map((row) => row.kind)

describe('buildAddressSuggestions', () => {
  it('opens with the ports, then bookmarks, then history when the field is empty', () => {
    const rows = buildAddressSuggestions({ input: '', bookmarks, history, ports })
    expect(kinds('')).toEqual([
      ESuggestionKind.Port,
      ESuggestionKind.Port,
      ESuggestionKind.Bookmark,
      ESuggestionKind.Bookmark,
      ESuggestionKind.History,
      ESuggestionKind.History,
    ])
    expect(rows[0]?.label).toBe('next dev')
    expect(rows[0]?.detail).toBe('Port 3000')
    expect(rows[1]?.detail).toBe('Port 8080, stopped')
    expect(rows[0]?.submit).toBe('https://p-3000.preview.example.dev')
  })

  it('drops a history row that repeats a bookmark', () => {
    const rows = buildAddressSuggestions({ input: '', bookmarks, history, ports })
    const guides = rows.filter((row) => row.submit === 'https://docs.example.com/guide')
    expect(guides).toHaveLength(1)
    expect(guides[0]?.kind).toBe(ESuggestionKind.Bookmark)
  })

  it('puts a go-to row first for a navigable input', () => {
    const rows = buildAddressSuggestions({ input: 'localhost:3000', bookmarks, history, ports })
    expect(rows[0]).toEqual({
      id: 'go-to',
      kind: ESuggestionKind.GoTo,
      label: 'localhost:3000',
      detail: 'Go to address',
      submit: 'localhost:3000',
    })
  })

  it('lists the library under the current address while the field is pristine', () => {
    const rows = buildAddressSuggestions({
      input: 'https://example.com/report',
      bookmarks,
      history,
      ports,
      pristine: true,
    })
    expect(rows[0]?.kind).toBe(ESuggestionKind.GoTo)
    expect(rows.map((row) => row.kind)).toEqual([
      ESuggestionKind.GoTo,
      ESuggestionKind.Port,
      ESuggestionKind.Port,
      ESuggestionKind.Bookmark,
      ESuggestionKind.Bookmark,
      ESuggestionKind.History,
      ESuggestionKind.History,
    ])
  })

  it('drops a library row that repeats the current address', () => {
    const rows = buildAddressSuggestions({
      input: 'https://docs.example.com/guide',
      bookmarks,
      history,
      ports: [],
      pristine: true,
    })
    const guides = rows.filter((row) => row.submit === 'https://docs.example.com/guide')
    expect(guides.map((row) => row.kind)).toEqual([ESuggestionKind.GoTo])
  })

  it('puts an explicit Google search row first for words and prose', () => {
    const rows = buildAddressSuggestions({
      input: 'how do i center a div',
      bookmarks,
      history,
      ports,
    })
    expect(rows[0]?.kind).toBe(ESuggestionKind.Search)
    expect(rows[0]?.label).toBe('Search Google for “how do i center a div”')
    expect(rows[0]?.submit).toBe('https://www.google.com/search?q=how%20do%20i%20center%20a%20div')
  })

  it('filters the entries by title, url or port number', () => {
    expect(buildAddressSuggestions({ input: 'guide', bookmarks, history, ports })[0]?.kind).toBe(
      ESuggestionKind.Search,
    )
    const rows = buildAddressSuggestions({ input: 'guide', bookmarks, history, ports })
    expect(rows.filter((row) => row.kind === ESuggestionKind.Bookmark)).toHaveLength(1)
    expect(
      buildAddressSuggestions({ input: '8080', bookmarks, history, ports }).map((row) => row.kind),
    ).toContain(ESuggestionKind.Port)
    expect(
      buildAddressSuggestions({ input: 'news', bookmarks, history, ports }).map((row) => row.kind),
    ).toContain(ESuggestionKind.History)
  })

  it('returns only a blocking row for an input that must not be sent', () => {
    const rows = buildAddressSuggestions({
      input: 'javascript:alert(1)',
      bookmarks,
      history,
      ports,
    })
    expect(rows).toEqual([
      {
        id: 'blocked',
        kind: ESuggestionKind.Blocked,
        label: 'Not a web address',
        detail: 'Type a port, a path or a URL',
        submit: null,
      },
    ])
  })

  it('caps the list', () => {
    const rows = buildAddressSuggestions({ input: '', bookmarks, history, ports, limit: 2 })
    expect(rows).toHaveLength(2)
  })

  it('puts a matching row before a weaker match of the same source', () => {
    const rows = buildAddressSuggestions({
      input: 'example',
      bookmarks: [],
      history,
      ports: [],
    })
    expect(rows.map((row) => row.kind)).toEqual([
      ESuggestionKind.Search,
      ESuggestionKind.History,
      ESuggestionKind.History,
      ESuggestionKind.History,
    ])
    expect(rows[1]?.detail).toBe('news.example.com')
  })
})
