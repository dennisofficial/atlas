import { describe, expect, it } from 'bun:test'

import { renderFetchedPage, renderFindings } from '../render'
import { EWebSearchBackend } from '../search'

const page = {
  url: 'https://example.com/',
  finalUrl: 'https://example.com/',
  bytes: 100,
  body: 'the body',
  truncated: false,
}

describe('renderFetchedPage', () => {
  it('says nothing about a redirect when there was none', () => {
    expect(renderFetchedPage(page).text).not.toContain('Redirected')
  })

  it('names both urls when the page actually moved', () => {
    const moved = renderFetchedPage({ ...page, finalUrl: 'https://example.com/docs.md' })
    expect(moved.text).toContain('Redirected to: https://example.com/docs.md')
  })

  it('admits when the page was cut rather than letting it read as whole', () => {
    expect(renderFetchedPage({ ...page, truncated: true }).text).toContain('cut off')
  })

  it('hands the body over plainly and names the lane for the assembly to wrap', () => {
    const rendered = renderFetchedPage({ ...page, title: 'A Title' })
    expect(rendered.text).toContain('Title: A Title')
    expect(rendered.text).toContain('the body')
    expect(rendered.text).not.toContain('<system-untrusted')
    expect(rendered.envelope).toMatchObject({ source: 'https://example.com/', body: 'the body' })
  })
})

describe('renderFindings', () => {
  const findings = {
    query: 'bun glob',
    backend: EWebSearchBackend.DuckDuckGo,
    results: [
      { title: 'Glob', url: 'https://bun.com/glob', snippet: 'native globbing' },
      { title: 'Ref', url: 'https://bun.com/ref', content: 'the whole page text' },
    ],
  }

  it('numbers the results and marks the lot as one untrusted lane', () => {
    const rendered = renderFindings(findings)
    expect(rendered.text).toContain('1. Glob')
    expect(rendered.text).toContain('https://bun.com/glob')
    expect(rendered.text).toContain('native globbing')
    expect(rendered.text).toContain('2. Ref')
    expect(rendered.text).toContain('the whole page text')
    expect(rendered.text).not.toContain('<system-untrusted')
    expect(rendered.envelope?.source).toBe('duckduckgo search: bun glob')
  })

  it('says plainly when a search found nothing, without an empty envelope', () => {
    const rendered = renderFindings({ ...findings, results: [] })
    expect(rendered.text).toContain('No results')
    expect(rendered.envelope).toBeUndefined()
  })
})
