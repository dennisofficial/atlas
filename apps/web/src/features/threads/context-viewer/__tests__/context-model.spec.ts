import { describe, expect, it } from 'bun:test'

import {
  ERenderKind,
  fileSizeLabelOf,
  isHtmlPath,
  isMarkdownPath,
  renderKindOf,
} from '../context-model'

describe('isHtmlPath', () => {
  it('matches html extensions only', () => {
    expect(isHtmlPath('artifacts/pr-794-deck.html')).toBe(true)
    expect(isHtmlPath('INDEX.HTM')).toBe(true)
    expect(isHtmlPath('notes.md')).toBe(false)
    expect(isHtmlPath('page.html.txt')).toBe(false)
  })
})

describe('isMarkdownPath', () => {
  it('matches markdown extensions only', () => {
    expect(isMarkdownPath('plans/a.md')).toBe(true)
    expect(isMarkdownPath('A.MARKDOWN')).toBe(true)
    expect(isMarkdownPath('notes.txt')).toBe(false)
    expect(isMarkdownPath('md')).toBe(false)
  })
})

describe('renderKindOf', () => {
  it('renders markdown and html, leaves everything else as source', () => {
    expect(renderKindOf('packages/db/AGENTS.md')).toBe(ERenderKind.Markdown)
    expect(renderKindOf('docs/page.mdx')).toBe(ERenderKind.Markdown)
    expect(renderKindOf('site/index.html')).toBe(ERenderKind.Html)
    expect(renderKindOf('OLD.HTM')).toBe(ERenderKind.Html)
    expect(renderKindOf('src/client.ts')).toBeNull()
    expect(renderKindOf('page.html.ts')).toBeNull()
  })
})

describe('fileSizeLabelOf', () => {
  it('reads bytes, then KiB, then MiB', () => {
    expect(fileSizeLabelOf(3)).toBe('3 B')
    expect(fileSizeLabelOf(2048)).toBe('2.0 KiB')
    expect(fileSizeLabelOf(5 * 1024 * 1024)).toBe('5.0 MiB')
  })
})
