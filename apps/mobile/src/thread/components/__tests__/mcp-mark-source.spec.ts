import { describe, expect, it } from 'bun:test'

import { mcpMarkEdgeOf, mcpMarkSourceOf } from '../mcp-mark-source'

describe('mcpMarkSourceOf', () => {
  const both = { light: 'light.png', dark: 'dark.png' }

  it('picks the variant of the current theme', () => {
    expect(mcpMarkSourceOf({ icon: both, dark: false, failed: undefined })).toBe('light.png')
    expect(mcpMarkSourceOf({ icon: both, dark: true, failed: undefined })).toBe('dark.png')
  })

  it('falls back to the other variant when the theme has none', () => {
    expect(mcpMarkSourceOf({ icon: { dark: 'dark.png' }, dark: false, failed: undefined })).toBe(
      'dark.png',
    )
    expect(mcpMarkSourceOf({ icon: { light: 'light.png' }, dark: true, failed: undefined })).toBe(
      'light.png',
    )
  })

  it('has no source without an icon', () => {
    expect(mcpMarkSourceOf({ icon: undefined, dark: false, failed: undefined })).toBeNull()
    expect(mcpMarkSourceOf({ icon: {}, dark: true, failed: undefined })).toBeNull()
  })

  it('has no source once that source failed to load', () => {
    expect(mcpMarkSourceOf({ icon: both, dark: true, failed: 'dark.png' })).toBeNull()
  })

  it('tries the source of the other theme after a failure of a different one', () => {
    expect(mcpMarkSourceOf({ icon: both, dark: false, failed: 'dark.png' })).toBe('light.png')
  })
})

describe('mcpMarkEdgeOf', () => {
  it('draws the edge only in the theme the server flagged', () => {
    const icon = { light: 'light.png', dark: 'dark.png', darkEdge: true }
    expect(mcpMarkEdgeOf({ icon, dark: true })).toBe(true)
    expect(mcpMarkEdgeOf({ icon, dark: false })).toBe(false)
  })

  it('draws no edge for an unflagged icon or none at all', () => {
    expect(mcpMarkEdgeOf({ icon: { light: 'light.png' }, dark: true })).toBe(false)
    expect(mcpMarkEdgeOf({ icon: undefined, dark: false })).toBe(false)
  })
})
