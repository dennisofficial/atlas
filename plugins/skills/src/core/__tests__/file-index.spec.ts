import { describe, expect, it } from 'bun:test'

import {
  ESkillFileKind,
  SKILL_INDEX_MAX_LINES,
  skillFileIndexLinesOf,
  skillFileKindOf,
  skillFileSizeOf,
  type SkillFileEntry,
} from '../file-index'

const page = (index: number, sizeBytes = 100_000): SkillFileEntry => ({
  path: `assets/book-page-${String(index).padStart(3, '0')}.jpg`,
  kind: ESkillFileKind.Image,
  sizeBytes,
})

const pages = (from: number, to: number): readonly SkillFileEntry[] =>
  Array.from({ length: to - from + 1 }, (_one, index) => page(from + index))

describe('skillFileKindOf', () => {
  it('calls every picture extension an image whatever the row says', () => {
    for (const extension of ['jpg', 'jpeg', 'png', 'gif', 'webp']) {
      expect(skillFileKindOf({ path: `a.${extension}`, isText: false })).toBe(ESkillFileKind.Image)
      expect(skillFileKindOf({ path: `a.${extension}`, isText: true })).toBe(ESkillFileKind.Image)
    }
  })

  it('separates text from the other binaries', () => {
    expect(skillFileKindOf({ path: 'references/a.md', isText: true })).toBe(ESkillFileKind.Text)
    expect(skillFileKindOf({ path: 'assets/a.pdf', isText: false })).toBe(ESkillFileKind.Binary)
  })
})

describe('skillFileSizeOf', () => {
  it('reads bytes, kilobytes and megabytes', () => {
    expect(skillFileSizeOf(12)).toBe('12 B')
    expect(skillFileSizeOf(2_589)).toBe('3 KB')
    expect(skillFileSizeOf(95_418)).toBe('93 KB')
    expect(skillFileSizeOf(5_200_000)).toBe('5.0 MB')
  })
})

describe('skillFileIndexLinesOf', () => {
  it('lists each file with its kind and size, sorted by path', () => {
    const index = skillFileIndexLinesOf([
      { path: 'references/two.md', kind: ESkillFileKind.Text, sizeBytes: 2_048 },
      { path: 'assets/cover.png', kind: ESkillFileKind.Image, sizeBytes: 10_240 },
    ])
    expect(index.lines).toEqual([
      'assets/cover.png (image, 10 KB)',
      'references/two.md (text, 2 KB)',
    ])
    expect(index.elidedFiles).toBe(0)
  })

  it('collapses a long run of numbered pictures in one folder into a single line', () => {
    const index = skillFileIndexLinesOf(pages(1, 565))
    expect(index.lines).toHaveLength(1)
    expect(index.lines[0]).toContain('assets/book-page-001.jpg … book-page-565.jpg')
    expect(index.lines[0]).toContain('(565 images, 53.9 MB total)')
  })

  it('does not collapse a short run', () => {
    expect(skillFileIndexLinesOf(pages(1, 4)).lines).toHaveLength(4)
  })

  it('breaks a run at a gap in the numbering', () => {
    const index = skillFileIndexLinesOf([...pages(1, 5), ...pages(7, 11)])
    expect(index.lines).toHaveLength(2)
    expect(index.lines[0]).toContain('assets/book-page-001.jpg … book-page-005.jpg')
    expect(index.lines[1]).toContain('assets/book-page-007.jpg … book-page-011.jpg')
  })

  it('stops at the line cap and counts the files it left out', () => {
    const spread = Array.from({ length: SKILL_INDEX_MAX_LINES + 30 }, (_one, index) => ({
      path: `references/note-${String(index).padStart(4, '0')}x.md`,
      kind: ESkillFileKind.Text,
      sizeBytes: 1_000,
    }))
    const index = skillFileIndexLinesOf(spread)
    expect(index.lines).toHaveLength(SKILL_INDEX_MAX_LINES)
    expect(index.elidedFiles).toBe(30)
    expect(index.lines.join('\n')).not.toContain('note-0229x.md')
  })

  it('keeps the ui-design asset list bounded and names the page run', () => {
    const assets: SkillFileEntry[] = [
      ...pages(1, 565),
      { path: 'assets/book-outline.json', kind: ESkillFileKind.Text, sizeBytes: 5_487 },
      { path: 'assets/coverage/book.json', kind: ESkillFileKind.Text, sizeBytes: 60_000 },
      ...Array.from({ length: 118 }, (_one, index) => ({
        path: `references/page-${String(index).padStart(3, '0')}z.md`,
        kind: ESkillFileKind.Text,
        sizeBytes: 4_000,
      })),
    ]
    const index = skillFileIndexLinesOf(assets)
    const text = index.lines.join('\n')
    expect(index.lines.length).toBeLessThanOrEqual(SKILL_INDEX_MAX_LINES)
    expect(text).toContain('assets/book-page-001.jpg … book-page-565.jpg')
    expect(text).toContain('assets/coverage/book.json (text')
    expect(index.lines).toHaveLength(121)
    expect(index.elidedFiles).toBe(0)
  })
})
