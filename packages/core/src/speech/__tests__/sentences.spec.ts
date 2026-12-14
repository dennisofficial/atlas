import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'

import { oneLine } from '../../text/one-line'
import { splitSentences } from '../sentences'

describe('splitSentences', () => {
  it('splits on terminal punctuation followed by a capital', () => {
    expect(splitSentences('First one. Second one! Third one?')).toEqual([
      'First one.',
      'Second one!',
      'Third one?',
    ])
  })

  it('does not split after a common abbreviation', () => {
    expect(splitSentences('Bring tools, etc. Then go.')).toEqual(['Bring tools, etc. Then go.'])
    expect(splitSentences('Use e.g. This style. Done.')).toEqual(['Use e.g. This style.', 'Done.'])
  })

  it('does not split after a single uppercase initial', () => {
    expect(splitSentences('Ask J. Smith about it. He knows.')).toEqual([
      'Ask J. Smith about it.',
      'He knows.',
    ])
  })

  it('does not split inside decimals or versions', () => {
    expect(splitSentences('The value rose 1.5x today. It held.')).toEqual([
      'The value rose 1.5x today.',
      'It held.',
    ])
    expect(splitSentences('We shipped v2.1 yesterday. It works.')).toEqual([
      'We shipped v2.1 yesterday.',
      'It works.',
    ])
  })

  it('does not split inside file names', () => {
    expect(splitSentences('Open read-aloud.ts now. Then close.')).toEqual([
      'Open read-aloud.ts now.',
      'Then close.',
    ])
  })

  it('keeps a closing quote or paren with the sentence it ends', () => {
    expect(splitSentences('She said "stop." Then left.')).toEqual([
      'She said "stop."',
      'Then left.',
    ])
    expect(splitSentences('It works (mostly.) Next one.')).toEqual([
      'It works (mostly.)',
      'Next one.',
    ])
  })

  it('collapses whitespace and trims', () => {
    expect(splitSentences('  a  b\n c.  ')).toEqual(['a b c.'])
  })

  it('returns nothing for empty input', () => {
    expect(splitSentences('')).toEqual([])
    expect(splitSentences(' \n\t ')).toEqual([])
  })

  it('splits a long sentence below the length limit', () => {
    const clause = 'this clause keeps going for a while without terminal punctuation'
    const long = `${Array.from({ length: 8 }, () => clause).join('; ')}.`
    const pieces = splitSentences(long)
    expect(pieces.length).toBeGreaterThan(1)
    for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(280)
    expect(pieces.join(' ')).toBe(oneLine(long))
  })

  it('splits a long sentence with no separators at single spaces', () => {
    const long = `${Array.from({ length: 120 }, (_, index) => `word${index}`).join(' ')}.`
    expect(long.length).toBeGreaterThan(700)
    const pieces = splitSentences(long)
    expect(pieces.length).toBeGreaterThan(1)
    for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(280)
    expect(pieces.join(' ')).toBe(oneLine(long))
  })

  it('joins back to the normalized input for any text', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        expect(splitSentences(text).join(' ')).toBe(oneLine(text))
      }),
    )
  })
})
