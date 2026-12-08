import { describe, expect, it } from 'bun:test'

import { TOOL_EFFECTS, toToolEffect } from '../effect-order'

describe('toToolEffect', () => {
  it('reads back every effect it can write', () => {
    for (const effect of TOOL_EFFECTS) {
      expect(toToolEffect(effect)).toBe(effect)
    }
  })

  it('rejects anything that is not an effect', () => {
    expect(toToolEffect('reed')).toBeUndefined()
    expect(toToolEffect('')).toBeUndefined()
    expect(toToolEffect('READ')).toBeUndefined()
  })
})
