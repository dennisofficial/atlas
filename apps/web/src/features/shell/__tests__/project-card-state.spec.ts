import { describe, expect, it } from 'bun:test'

import { EGroupCard, groupCardOf, isMousePointer } from '../project-card-state'

describe('groupCardOf', () => {
  it('marks the group of the active session as selected, even when hovered', () => {
    expect(groupCardOf({ selected: true, hovered: true })).toBe(EGroupCard.Selected)
  })

  it('tints a hovered unselected group', () => {
    expect(groupCardOf({ selected: false, hovered: true })).toBe(EGroupCard.Hovered)
  })

  it('leaves an idle group plain', () => {
    expect(groupCardOf({ selected: false, hovered: false })).toBe(EGroupCard.Plain)
  })
})

describe('isMousePointer', () => {
  it('hovers only for a mouse, so touch never sticks', () => {
    expect(isMousePointer('mouse')).toBe(true)
    expect(isMousePointer('touch')).toBe(false)
    expect(isMousePointer('pen')).toBe(false)
  })
})
