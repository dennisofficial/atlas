import { describe, expect, it } from 'bun:test'

import { skillPathOf } from '../file-path'

describe('skillPathOf', () => {
  const kept: readonly [string, string][] = [
    ['references/one.md', 'references/one.md'],
    ['./references/one.md', 'references/one.md'],
    ['references//one.md', 'references/one.md'],
    ['references/../references/one.md', 'references/one.md'],
    ['assets/../references/deep/two.md', 'references/deep/two.md'],
    ['references/a/b/../c.md', 'references/a/c.md'],
  ]

  for (const [raw, expected] of kept) {
    it(`resolves ${raw} to ${expected}`, () => {
      expect(skillPathOf(raw)).toEqual({ ok: true, path: expected })
    })
  }

  const refused: readonly [string, string][] = [
    ['../outside.md', 'leaves the skill root'],
    ['references/../../outside.md', 'leaves the skill root'],
    ['/etc/passwd', 'absolute'],
    ['', 'empty'],
    ['./', 'names no file'],
  ]

  for (const [raw, reason] of refused) {
    it(`refuses ${JSON.stringify(raw)} because the path ${reason}`, () => {
      const result = skillPathOf(raw)
      expect(result.ok).toBe(false)
      expect(result.ok ? '' : result.reason).toContain(reason)
    })
  }
})
