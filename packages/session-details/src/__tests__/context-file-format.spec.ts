import { describe, expect, it } from 'bun:test'

import { fileSizeLabelOf, isMarkdownPath } from '../context-file-format'

describe('isMarkdownPath', () => {
  it('matches markdown extensions in any case', () => {
    expect(isMarkdownPath('notes/plan.md')).toBe(true)
    expect(isMarkdownPath('README.MARKDOWN')).toBe(true)
    expect(isMarkdownPath('page.mdx')).toBe(true)
  })

  it('rejects other files', () => {
    expect(isMarkdownPath('main.ts')).toBe(false)
    expect(isMarkdownPath('md')).toBe(false)
  })
})

describe('fileSizeLabelOf', () => {
  it('scales from bytes to MiB', () => {
    expect(fileSizeLabelOf(512)).toBe('512 B')
    expect(fileSizeLabelOf(2048)).toBe('2.0 KiB')
    expect(fileSizeLabelOf(3 * 1024 * 1024)).toBe('3.0 MiB')
  })
})
