import { describe, expect, it } from 'bun:test'

import { BUILT_IN_SKILLS } from '../builtin.generated'

const referenceLinksOf = (text: string): readonly string[] => [
  ...new Set([...text.matchAll(/\]\((references\/[^)\s]+)\)/g)].map((match) => match[1] ?? '')),
]

describe('built-in skill references', () => {
  for (const skill of BUILT_IN_SKILLS) {
    it(`resolves every reference link of ${skill.name}`, () => {
      const paths = new Set(skill.files.map((file) => file.path))
      const missing = referenceLinksOf(skill.text).filter((link) => !paths.has(link))
      expect(missing).toEqual([])
    })
  }
})
