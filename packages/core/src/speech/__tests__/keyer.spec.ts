import { describe, expect, it } from 'bun:test'

import { createSpeechKeyer, ESpeechSegment } from '../keyer'

describe('createSpeechKeyer', () => {
  it('numbers duplicate prose by occurrence', () => {
    const keyer = createSpeechKeyer()
    expect(keyer.prose('Hello world')).toBe('s:hello world#0')
    expect(keyer.prose('Hello world')).toBe('s:hello world#1')
    expect(keyer.prose('  Hello   World  ')).toBe('s:hello world#2')
  })

  it('keys different prose by its own text', () => {
    const keyer = createSpeechKeyer()
    expect(keyer.prose('one')).toBe('s:one#0')
    expect(keyer.prose('two')).toBe('s:two#0')
  })

  it('counts blocks per kind', () => {
    const keyer = createSpeechKeyer()
    expect(keyer.block(ESpeechSegment.Code)).toBe('code#0')
    expect(keyer.block(ESpeechSegment.Code)).toBe('code#1')
    expect(keyer.block(ESpeechSegment.Table)).toBe('table#0')
    expect(keyer.block(ESpeechSegment.Diagram)).toBe('diagram#0')
  })
})
