import { describe, expect, it } from 'bun:test'

import {
  type IHighlightResult,
  highlightKeyOf,
  shouldHighlight,
  tokensForRequest,
} from '../markdown/code-highlight'

const TOKENS = [[{ text: 'const a = 1', color: null }]]

describe('keyed highlight result', () => {
  it('draws no tokens until a request has settled for this render', () => {
    const key = highlightKeyOf({ code: 'const a = 1', language: 'ts', dark: false })

    expect(tokensForRequest({ result: null, key })).toBeNull()
  })

  it('draws the tokens of the request that matches the current render', () => {
    const key = highlightKeyOf({ code: 'const a = 1', language: 'ts', dark: false })
    const result: IHighlightResult = { key, tokens: TOKENS }

    expect(tokensForRequest({ result, key })).toBe(TOKENS)
  })

  it('draws no tokens when the result belongs to another source, scheme or language', () => {
    const key = highlightKeyOf({ code: 'const a = 1', language: 'ts', dark: false })
    const result: IHighlightResult = { key, tokens: TOKENS }

    expect(
      tokensForRequest({
        result,
        key: highlightKeyOf({ code: 'const b = 2', language: 'ts', dark: false }),
      }),
    ).toBeNull()
    expect(
      tokensForRequest({
        result,
        key: highlightKeyOf({ code: 'const a = 1', language: 'ts', dark: true }),
      }),
    ).toBeNull()
    expect(
      tokensForRequest({
        result,
        key: highlightKeyOf({ code: 'const a = 1', language: 'py', dark: false }),
      }),
    ).toBeNull()
  })

  it('draws no tokens once the fence stops being highlightable', () => {
    const result: IHighlightResult = {
      key: highlightKeyOf({ code: 'const a = 1', language: undefined, dark: false }),
      tokens: TOKENS,
    }
    const closed = shouldHighlight({ closed: false, value: 'const a = 1' })

    expect(closed).toBe(false)
    expect(tokensForRequest({ result, key: closed ? 'stale' : null })).toBeNull()
  })
})
