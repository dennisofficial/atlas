import { describe, expect, it } from 'bun:test'

import { fileLinkOf, normalizedFilePathOf } from '../file-link'

describe('fileLinkOf', () => {
  it('resolves a sibling link from the current file directory', () => {
    expect(fileLinkOf({ href: 'audit.json', path: 'artifacts/cpu-benchmark.md' })).toEqual({
      path: 'artifacts/audit.json',
    })
  })

  it('resolves a report link into its evidence folder', () => {
    expect(
      fileLinkOf({
        href: '../evidence/cpu-benchmark/audit.json',
        path: 'artifacts/cpu-benchmark.md',
      }),
    ).toEqual({ path: 'evidence/cpu-benchmark/audit.json' })
  })

  it('resolves a dot-slash link from the current file directory', () => {
    expect(fileLinkOf({ href: './notes.md', path: 'docs/guide.md' })).toEqual({
      path: 'docs/notes.md',
    })
  })

  it('resolves a parent link that stays inside the scope', () => {
    expect(fileLinkOf({ href: '../../readme.md', path: 'docs/deep/guide.md' })).toEqual({
      path: 'readme.md',
    })
  })

  it('resolves a rooted link from the scope root', () => {
    expect(fileLinkOf({ href: '/evidence/audit.json', path: 'artifacts/report.md' })).toEqual({
      path: 'evidence/audit.json',
    })
  })

  it('normalizes dot segments', () => {
    expect(fileLinkOf({ href: 'a/./b/../c.md', path: 'docs/guide.md' })).toEqual({
      path: 'docs/a/c.md',
    })
  })

  it('decodes percent-encoded path segments', () => {
    expect(
      fileLinkOf({ href: '../evidence/my%20report.json', path: 'artifacts/report.md' }),
    ).toEqual({ path: 'evidence/my report.json' })
  })

  it('strips a query and a fragment before resolving', () => {
    expect(fileLinkOf({ href: 'audit.json?raw=1#top', path: 'artifacts/report.md' })).toEqual({
      path: 'artifacts/audit.json',
    })
  })

  it('resolves a link from a file at the root', () => {
    expect(fileLinkOf({ href: 'notes.md', path: 'plan.md' })).toEqual({ path: 'notes.md' })
  })

  it('ignores external, protocol-relative, mail and fragment links', () => {
    expect(fileLinkOf({ href: 'https://example.com/a', path: 'plan.md' })).toBeUndefined()
    expect(fileLinkOf({ href: 'mailto:someone@example.com', path: 'plan.md' })).toBeUndefined()
    expect(fileLinkOf({ href: '//example.com/a', path: 'plan.md' })).toBeUndefined()
    expect(fileLinkOf({ href: '#section', path: 'plan.md' })).toBeUndefined()
    expect(fileLinkOf({ href: '', path: 'plan.md' })).toBeUndefined()
  })

  it('refuses a link that walks past the scope root', () => {
    expect(fileLinkOf({ href: '../../../secret.md', path: 'docs/guide.md' })).toBeNull()
  })

  it('refuses a local link with no target', () => {
    expect(fileLinkOf({ href: '?raw=1', path: 'docs/guide.md' })).toBeNull()
  })

  it('refuses a link with a malformed escape', () => {
    expect(fileLinkOf({ href: 'bad%zzname.md', path: 'docs/guide.md' })).toBeNull()
  })

  it('decodes before splitting, so an encoded separator normalizes too', () => {
    expect(fileLinkOf({ href: 'a%2Fb%2F..%2Fc.md', path: 'docs/guide.md' })).toEqual({
      path: 'docs/a/c.md',
    })
  })

  it('refuses an encoded separator that walks past the scope root', () => {
    expect(fileLinkOf({ href: '..%2Fsecret.md', path: 'guide.md' })).toBeNull()
  })

  it('keeps a literal hash, question mark and percent in a filename', () => {
    expect(fileLinkOf({ href: 'a%23b.md', path: 'docs/guide.md' })).toEqual({
      path: 'docs/a#b.md',
    })
    expect(fileLinkOf({ href: 'a%3Fb.md', path: 'docs/guide.md' })).toEqual({
      path: 'docs/a?b.md',
    })
    expect(fileLinkOf({ href: 'a%25b.md', path: 'docs/guide.md' })).toEqual({
      path: 'docs/a%b.md',
    })
    expect(fileLinkOf({ href: 'a%2520b.md', path: 'docs/guide.md' })).toEqual({
      path: 'docs/a%20b.md',
    })
  })
})

describe('normalizedFilePathOf', () => {
  it('normalizes a decoded filesystem path without touching its characters', () => {
    expect(normalizedFilePathOf('artifacts/a#b?.c%.md')).toBe('artifacts/a#b?.c%.md')
    expect(normalizedFilePathOf('a/./b/../c.md')).toBe('a/c.md')
    expect(normalizedFilePathOf('/a/b')).toBe('a/b')
  })

  it('refuses a path that leaves the root or names nothing', () => {
    expect(normalizedFilePathOf('../secret')).toBeUndefined()
    expect(normalizedFilePathOf('')).toBeUndefined()
    expect(normalizedFilePathOf('./')).toBeUndefined()
  })
})
