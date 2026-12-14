import { describe, expect, it } from 'bun:test'

import { spokenFormOf } from '../spoken'

describe('spokenFormOf', () => {
  const cases: ReadonlyArray<[string, string]> = [
    ['See https://example.com/x for more', 'See link for more'],
    ['A \u2192 B', 'A to B'],
    ['a -> b', 'a to b'],
    ['\u2248 5 items', 'about 5 items'],
    ['3\u00d74', '3x4'],
    ['Great job \ud83c\udf89 done', 'Great job done'],
    ['This is **bold** and _italic_ and `code`.', 'This is bold and italic and code.'],
    ['| a | b |', 'a b'],
    ['A # heading', 'A heading'],
    ['open my_file.ts here', 'open my_file.ts here'],
    ['keep  double   spaces', 'keep double spaces'],
  ]

  for (const [input, expected] of cases) {
    it(`speaks ${JSON.stringify(input)} as ${JSON.stringify(expected)}`, () => {
      expect(spokenFormOf(input)).toBe(expected)
    })
  }

  it('returns empty when only markup remains', () => {
    expect(spokenFormOf('**')).toBe('')
  })
})
