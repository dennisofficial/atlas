import { describe, expect, it } from 'bun:test'

import { mcpIconVariantsOf } from '../mcp-icon-variants'

describe('mcpIconVariantsOf', () => {
  it('keeps each variant for its own theme', () => {
    expect(mcpIconVariantsOf({ light: 'l.png', dark: 'd.png' })).toEqual({
      light: 'l.png',
      dark: 'd.png',
    })
  })

  it('uses the dark variant on light when only dark exists', () => {
    expect(mcpIconVariantsOf({ dark: 'd.png' })).toEqual({ light: 'd.png', dark: 'd.png' })
  })

  it('uses the light variant on dark when only light exists', () => {
    expect(mcpIconVariantsOf({ light: 'l.png' })).toEqual({ light: 'l.png', dark: 'l.png' })
  })

  it('has no variants without an icon or with an empty one', () => {
    expect(mcpIconVariantsOf(undefined)).toBeNull()
    expect(mcpIconVariantsOf({})).toBeNull()
  })
})
