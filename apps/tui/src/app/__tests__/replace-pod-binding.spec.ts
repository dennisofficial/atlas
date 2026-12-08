import { describe, expect, it } from 'bun:test'

import { chordMatches } from '../../ui/keys'
import { replacePodBindingsOf } from '../replace-pod-binding'

const shiftR = { name: 'r', sequence: 'R', shift: true }

describe('the R chord', () => {
  it('is absent while replace is not offered', () => {
    const bindings = replacePodBindingsOf({
      offered: false,
      draftIsEmpty: () => true,
      onOpen: () => undefined,
    })
    expect(bindings).toEqual([])
  })

  it('opens the confirm on shift+r when offered and the draft is empty', () => {
    let opened = 0
    const [binding] = replacePodBindingsOf({
      offered: true,
      draftIsEmpty: () => true,
      onOpen: () => {
        opened += 1
      },
    })
    if (binding === undefined) throw new Error('no binding')
    expect(chordMatches({ chord: binding.chord, press: shiftR })).toBe(true)
    expect(chordMatches({ chord: binding.chord, press: { name: 'r', sequence: 'r' } })).toBe(false)
    expect(binding.run()).toBe(true)
    expect(opened).toBe(1)
  })

  it('leaves the key to the composer while a draft is typed', () => {
    let opened = 0
    const [binding] = replacePodBindingsOf({
      offered: true,
      draftIsEmpty: () => false,
      onOpen: () => {
        opened += 1
      },
    })
    expect(binding?.run()).toBe(false)
    expect(opened).toBe(0)
  })
})
