import { describe, expect, it } from 'bun:test'

import { EContextTone } from '@dltech/atlas-core'

import { contextToneColorOf, isContextWarning } from '../context-bar'
import { theme } from '../theme'

describe('contextToneColorOf', () => {
  it('reads a calm or unknown reading in the meta ink', () => {
    expect(contextToneColorOf(EContextTone.Neutral)).toBe(theme.meta)
    expect(contextToneColorOf(EContextTone.Unknown)).toBe(theme.meta)
  })

  it('turns a warning yellow and a danger red', () => {
    expect(contextToneColorOf(EContextTone.Warning)).toBe(theme.warn)
    expect(contextToneColorOf(EContextTone.Danger)).toBe(theme.error)
  })
})

describe('isContextWarning', () => {
  it('spells the hint out from the point the reading turns yellow', () => {
    expect(isContextWarning(EContextTone.Neutral)).toBe(false)
    expect(isContextWarning(EContextTone.Unknown)).toBe(false)
    expect(isContextWarning(EContextTone.Warning)).toBe(true)
    expect(isContextWarning(EContextTone.Danger)).toBe(true)
  })
})
