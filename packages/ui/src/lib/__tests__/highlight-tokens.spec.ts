import { describe, expect, it } from 'bun:test'

import { type CodeTokenLines, highlightTokens } from '../highlight-tokens'
import { resolveLanguage } from '../shiki-core'

const plainTextOf = (lines: CodeTokenLines): string =>
  lines.map((line) => line.map((token) => token.text).join('')).join('\n')

const colorOf = ({ lines, text }: { lines: CodeTokenLines; text: string }): string | null =>
  lines.flat().find((token) => token.text === text)?.color ?? null

describe('resolve language', () => {
  it('resolves a fence name regardless of case, and through its alias', () => {
    expect(resolveLanguage('TS')).toBe('typescript')
    expect(resolveLanguage('Py')).toBe('python')
    expect(resolveLanguage('sh')).toBe('bash')
  })

  it('resolves nothing for a fence name it does not list', () => {
    expect(resolveLanguage('not-a-language')).toBeNull()
  })
})

describe('highlight tokens', () => {
  it('keeps the exact source, including tabs, blank lines and a trailing newline', async () => {
    const code = 'const a = 1\n\n\tconst b = 2\n'
    const lines = await highlightTokens({ code, language: 'typescript', dark: false })

    expect(lines).not.toBeNull()
    expect(plainTextOf(lines as CodeTokenLines)).toBe(code)
  })

  it('keeps the text of every token free of an ANSI style escape', async () => {
    const lines = await highlightTokens({ code: 'const a = 1', language: 'ts', dark: true })

    expect(lines?.flat().every((token) => !token.text.includes('\u001b'))).toBe(true)
  })

  it('colors a keyword apart from a number, in the palette of the requested scheme', async () => {
    const code = 'const value = 1'
    const light = (await highlightTokens({ code, language: 'ts', dark: false })) as CodeTokenLines
    const dark = (await highlightTokens({ code, language: 'ts', dark: true })) as CodeTokenLines
    const lightKeyword = colorOf({ lines: light, text: 'const' })
    const darkKeyword = colorOf({ lines: dark, text: 'const' })

    expect(lightKeyword).toMatch(/^#[0-9a-f]{3,8}$/i)
    expect(lightKeyword).not.toBe(colorOf({ lines: light, text: '1' }))
    expect(lightKeyword).not.toBe(darkKeyword)
  })

  it('colors the languages the transcript fences use most', async () => {
    const cases = [
      { language: 'typescript', code: 'const value: number = 1' },
      { language: 'javascript', code: 'function add(a, b) { return a + b }' },
      { language: 'python', code: 'def add(a, b):\n    return a + b' },
      { language: 'json', code: '{"a": 1, "b": true}' },
      { language: 'bash', code: 'bun test --watch' },
    ]

    for (const { language, code } of cases) {
      const lines = await highlightTokens({ code, language, dark: false })

      expect(plainTextOf(lines as CodeTokenLines)).toBe(code)
      expect(lines?.flat().some((token) => token.color !== null)).toBe(true)
    }
  })

  it('resolves a fence alias and an uppercase fence name', async () => {
    const code = 'const a = 1'

    expect(await highlightTokens({ code, language: 'sh', dark: true })).not.toBeNull()
    expect(await highlightTokens({ code, language: 'TS', dark: true })).not.toBeNull()
  })

  it('returns null for a fence it does not list, a fence with no language, and ansi', async () => {
    expect(
      await highlightTokens({ code: 'x = 1', language: 'not-a-language', dark: false }),
    ).toBeNull()
    expect(await highlightTokens({ code: 'x = 1', language: undefined, dark: false })).toBeNull()
    expect(await highlightTokens({ code: 'x = 1', language: 'ansi', dark: false })).toBeNull()
  })
})
