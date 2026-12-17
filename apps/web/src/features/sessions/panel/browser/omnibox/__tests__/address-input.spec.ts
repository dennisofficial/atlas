import { describe, expect, it } from 'bun:test'

import {
  bookmarkableUrlOf,
  classifyAddressInput,
  EAddressInput,
  searchUrlOf,
  urlKeyOf,
} from '../address-input'

describe('classifyAddressInput', () => {
  it.each([
    ['', EAddressInput.Empty],
    ['   ', EAddressInput.Empty],
    ['3000', EAddressInput.Navigable],
    [':3000', EAddressInput.Navigable],
    ['3000/settings', EAddressInput.Navigable],
    ['/api/health', EAddressInput.Navigable],
    ['localhost:3000', EAddressInput.Navigable],
    ['127.0.0.1:8080/docs', EAddressInput.Navigable],
    ['example.com', EAddressInput.Navigable],
    ['docs.example.com/guide?x=1', EAddressInput.Navigable],
    ['https://example.com/a', EAddressInput.Navigable],
    ['http://localhost:5173', EAddressInput.Navigable],
    ['web:3000', EAddressInput.Navigable],
    ['how do i center a div', EAddressInput.Search],
    ['atlas', EAddressInput.Search],
    ['re: budget notes for q1', EAddressInput.Search],
    ['https://example.com/a b', EAddressInput.Blocked],
    ['http:// exa mple.com', EAddressInput.Blocked],
    ['javascript: alert(1)', EAddressInput.Blocked],
    ['mailto: dennis@byatlas.io', EAddressInput.Blocked],
    ['javascript:alert(1)', EAddressInput.Blocked],
    ['mailto:dennis@byatlas.io', EAddressInput.Blocked],
    ['data:text/html,hi', EAddressInput.Blocked],
    ['file:///etc/passwd', EAddressInput.Blocked],
    ['chrome://settings', EAddressInput.Blocked],
    ['//evil.example.com', EAddressInput.Blocked],
    ['https://', EAddressInput.Blocked],
    ['https://user:secret@example.com', EAddressInput.Blocked],
    ['localhost:3000\nmalicious', EAddressInput.Blocked],
  ])('classifies %p as %p', (input, expected) => {
    expect(classifyAddressInput(input)).toBe(expected)
  })
})

describe('searchUrlOf', () => {
  it('builds a Google Search https URL with the query escaped', () => {
    expect(searchUrlOf('how do i center a div')).toBe(
      'https://www.google.com/search?q=how%20do%20i%20center%20a%20div',
    )
  })

  it('trims the query and escapes reserved characters', () => {
    expect(searchUrlOf('  a&b=c  ')).toBe('https://www.google.com/search?q=a%26b%3Dc')
  })
})

describe('bookmarkableUrlOf', () => {
  it('normalizes a web address', () => {
    expect(bookmarkableUrlOf('http://localhost:3000/docs')).toBe('http://localhost:3000/docs')
  })

  it('refuses an empty or non-web address', () => {
    expect(bookmarkableUrlOf('')).toBeNull()
    expect(bookmarkableUrlOf('javascript:alert(1)')).toBeNull()
  })
})

describe('urlKeyOf', () => {
  it('matches a trailing slash and a hash away', () => {
    expect(urlKeyOf('https://example.com/')).toBe(urlKeyOf('https://example.com'))
    expect(urlKeyOf('https://example.com/a#top')).toBe(urlKeyOf('https://example.com/a'))
  })

  it('keeps a real path difference', () => {
    expect(urlKeyOf('https://example.com/a/')).not.toBe(urlKeyOf('https://example.com/a'))
  })

  it('keeps a hash route apart from an anchor', () => {
    expect(urlKeyOf('https://app.example.com/#/settings')).toBe(
      'https://app.example.com/#/settings',
    )
    expect(urlKeyOf('https://app.example.com/#/settings')).not.toBe(
      urlKeyOf('https://app.example.com/#/reports'),
    )
    expect(urlKeyOf('https://example.com/a#section')).toBe(urlKeyOf('https://example.com/a'))
  })
})
