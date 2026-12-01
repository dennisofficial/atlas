import { describe, expect, it } from 'bun:test'

import { mcpServerTitleOf } from '../server-title'

describe('mcpServerTitleOf', () => {
  it.each([
    ['linear', 'Linear'],
    ['posthog', 'PostHog'],
    ['github', 'GitHub'],
    ['sentry', 'Sentry'],
    ['notion', 'Notion'],
    ['figma', 'Figma'],
    ['stripe', 'Stripe'],
    ['neon', 'Neon'],
    ['vercel', 'Vercel'],
    ['wispr-flow', 'Wispr Flow'],
    ['paper', 'Paper'],
  ])('spells the known server %s as %s', (name, title) => {
    expect(mcpServerTitleOf(name)).toBe(title)
  })

  it('matches a known server regardless of case', () => {
    expect(mcpServerTitleOf('PostHog')).toBe('PostHog')
    expect(mcpServerTitleOf('GITHUB')).toBe('GitHub')
  })

  it('ignores a -mcp or _mcp suffix', () => {
    expect(mcpServerTitleOf('linear-mcp')).toBe('Linear')
    expect(mcpServerTitleOf('Linear_MCP')).toBe('Linear')
    expect(mcpServerTitleOf('my-tools-mcp')).toBe('My Tools')
  })

  it('title-cases an unknown name word by word', () => {
    expect(mcpServerTitleOf('my-tools')).toBe('My Tools')
    expect(mcpServerTitleOf('my_internal tools')).toBe('My Internal Tools')
    expect(mcpServerTitleOf('docs')).toBe('Docs')
  })

  it('keeps the name when nothing is left to title', () => {
    expect(mcpServerTitleOf('mcp')).toBe('Mcp')
    expect(mcpServerTitleOf('')).toBe('')
  })
})
