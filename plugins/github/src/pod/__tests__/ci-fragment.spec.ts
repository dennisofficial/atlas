import { describe, expect, it } from 'bun:test'

import { CiFeedFragment } from '../ci-fragment'

describe('CiFeedFragment', () => {
  it('reproduces a CI failure locally before the next push', () => {
    const text = new CiFeedFragment().text().replace(/\n/gu, ' ')
    expect(text).toContain('reproduce it locally before you change anything')
    expect(text).toContain('push only when all of them pass')
    expect(text).toContain('Never push a guess to see what CI says')
  })
})
