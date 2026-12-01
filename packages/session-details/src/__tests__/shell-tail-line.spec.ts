import { describe, expect, it } from 'bun:test'

import { lastShellLineOf } from '../shell-tail-line'

describe('lastShellLineOf', () => {
  it('returns undefined without output', () => {
    expect(lastShellLineOf(undefined)).toBeUndefined()
    expect(lastShellLineOf('')).toBeUndefined()
  })

  it('skips trailing blank lines', () => {
    expect(lastShellLineOf('one\ntwo\n  \n\n')).toBe('two')
  })
})
