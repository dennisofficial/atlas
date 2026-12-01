import { describe, expect, it } from 'bun:test'

import type { ContextMirrorFile } from '@dltech/atlas-protocol'

import {
  contextFileViewOf,
  contextSectionOf,
  EContextFileView,
  EContextSection,
  extensionOf,
  fileNameOf,
  refreshKeyOf,
  toggledOpenOf,
  visibleContextRowsOf,
} from '../context-model'

const files = [
  { path: 'notes.md' },
  { path: 'src/a.ts' },
  { path: 'src/lib/b.ts' },
  { path: 'zeta.txt' },
]

describe('visibleContextRowsOf', () => {
  it('lists folders first and hides the children of a closed folder', () => {
    const rows = visibleContextRowsOf({ files, open: [] })
    expect(rows.map((row) => row.path)).toEqual(['src', 'notes.md', 'zeta.txt'])
    expect(rows[0]).toMatchObject({ isDirectory: true, expanded: false, depth: 0 })
  })

  it('nests the children of an open folder with their depth', () => {
    const rows = visibleContextRowsOf({ files, open: ['src', 'src/lib'] })
    expect(rows.map((row) => [row.path, row.depth])).toEqual([
      ['src', 0],
      ['src/lib', 1],
      ['src/lib/b.ts', 2],
      ['src/a.ts', 1],
      ['notes.md', 0],
      ['zeta.txt', 0],
    ])
    expect(rows[0]?.expanded).toBe(true)
  })

  it('ignores an open path that is a file', () => {
    const rows = visibleContextRowsOf({ files, open: ['notes.md'] })
    expect(rows.find((row) => row.path === 'notes.md')?.expanded).toBe(false)
  })
})

describe('toggledOpenOf', () => {
  it('adds a closed path and removes an open one', () => {
    expect(toggledOpenOf({ open: ['a'], path: 'b' })).toEqual(['a', 'b'])
    expect(toggledOpenOf({ open: ['a', 'b'], path: 'a' })).toEqual(['b'])
  })
})

describe('contextSectionOf', () => {
  it('hides while loading and when there are no files', () => {
    expect(contextSectionOf({ files: undefined, failed: false })).toBe(EContextSection.Hidden)
    expect(contextSectionOf({ files: [], failed: false })).toBe(EContextSection.Hidden)
  })

  it('shows a failure only when nothing was ever loaded', () => {
    expect(contextSectionOf({ files: undefined, failed: true })).toBe(EContextSection.Failed)
    expect(contextSectionOf({ files, failed: true })).toBe(EContextSection.Ready)
  })
})

describe('refreshKeyOf', () => {
  it('changes with a context change or a turn end', () => {
    const base = refreshKeyOf({ changed: undefined, turnEnds: 0 })
    expect(refreshKeyOf({ changed: { seq: 4, paths: ['a'] }, turnEnds: 0 })).not.toBe(base)
    expect(refreshKeyOf({ changed: undefined, turnEnds: 1 })).not.toBe(base)
    expect(refreshKeyOf({ changed: undefined, turnEnds: 0 })).toBe(base)
  })
})

describe('path helpers', () => {
  it('reads the extension and the file name', () => {
    expect(extensionOf('src/Main.TS')).toBe('ts')
    expect(extensionOf('Makefile')).toBe('')
    expect(extensionOf('.env')).toBe('')
    expect(fileNameOf('a/b/c.md')).toBe('c.md')
  })
})

const reference = {
  mime: 'application/pdf',
  bytes: 2048,
  url: 'https://u',
  downloadUrl: 'https://d',
}

describe('contextFileViewOf', () => {
  it('shows loading, then failure, before a file arrives', () => {
    expect(contextFileViewOf({ file: undefined, failed: false })).toEqual({
      type: EContextFileView.Loading,
    })
    expect(contextFileViewOf({ file: undefined, failed: true })).toEqual({
      type: EContextFileView.Failed,
    })
  })

  it('marks a pending file', () => {
    const file: ContextMirrorFile = { type: 'pending', path: 'a.md' }
    expect(contextFileViewOf({ file, failed: false })).toEqual({ type: EContextFileView.Pending })
  })

  it('renders markdown text as markdown and other text as code', () => {
    const md: ContextMirrorFile = {
      type: 'text',
      path: 'a.md',
      content: '# hi',
      truncated: true,
      bytes: 4,
    }
    const ts: ContextMirrorFile = { ...md, path: 'src/a.ts', content: 'x' }
    expect(contextFileViewOf({ file: md, failed: false })).toEqual({
      type: EContextFileView.Markdown,
      content: '# hi',
      truncated: true,
    })
    expect(contextFileViewOf({ file: ts, failed: false })).toEqual({
      type: EContextFileView.Code,
      content: 'x',
      language: 'ts',
      truncated: true,
    })
  })

  it('shows an image by url with its size', () => {
    const file: ContextMirrorFile = { type: 'image', path: 'a.png', ...reference }
    expect(contextFileViewOf({ file, failed: false })).toEqual({
      type: EContextFileView.Image,
      url: 'https://u',
      size: '2.0 KiB',
    })
  })

  it('opens a binary by its download url and media by their url', () => {
    const binary: ContextMirrorFile = { type: 'binary', path: 'a.pdf', ...reference }
    const video: ContextMirrorFile = { type: 'video', path: 'a.mp4', ...reference }
    expect(contextFileViewOf({ file: binary, failed: false })).toEqual({
      type: EContextFileView.Reference,
      url: 'https://d',
      description: 'application/pdf, 2.0 KiB',
    })
    expect(contextFileViewOf({ file: video, failed: false })).toMatchObject({ url: 'https://u' })
  })
})
