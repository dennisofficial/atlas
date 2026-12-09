import { describe, expect, it } from 'bun:test'
import { trpcBodyOf, unwrappedBodyOf } from '../testing'

const wrapped = (value: unknown): { atlasB64: string } => ({
  atlasB64: Buffer.from(JSON.stringify(value), 'utf8').toString('base64'),
})

describe('unwrappedBodyOf', () => {
  it.each([
    ['a wrapped object', wrapped({ sessionId: 's', n: 1 }), { sessionId: 's', n: 1 }],
    ['wrapped non-ASCII text', wrapped({ text: 'café ✓ 🚀 日本' }), { text: 'café ✓ 🚀 日本' }],
    ['a wrapped string', wrapped('plain'), 'plain'],
    ['a plain object', { sessionId: 's' }, { sessionId: 's' }],
    ['a wrap beside another key', { ...wrapped(1), other: 2 }, { ...wrapped(1), other: 2 }],
    ['a non-string wrap', { atlasB64: 7 }, { atlasB64: 7 }],
    ['null', null, null],
    ['undefined', undefined, undefined],
    ['a number', 3, 3],
  ])('decodes %s', (_, parsed, expected) => {
    expect(unwrappedBodyOf(parsed)).toEqual(expected)
  })
})

describe('trpcBodyOf', () => {
  it('reads an empty body as no input', () => {
    expect(trpcBodyOf('')).toBeUndefined()
  })

  it('parses and unwraps the JSON text a client sends', () => {
    expect(trpcBodyOf(JSON.stringify(wrapped({ value: 'é' })))).toEqual({ value: 'é' })
  })

  it('parses an unwrapped JSON text as is', () => {
    expect(trpcBodyOf('{"a":1}')).toEqual({ a: 1 })
  })
})
