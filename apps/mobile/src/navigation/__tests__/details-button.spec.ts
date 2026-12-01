import { describe, expect, it } from 'bun:test'

import { detailsHeaderItemOf } from '../details-button'

describe('detailsHeaderItemOf', () => {
  it('shows the outline symbol while the card is closed', () => {
    const item = detailsHeaderItemOf({ open: false, onToggle: () => undefined })
    expect(item).toMatchObject({
      type: 'button',
      label: 'Session details',
      accessibilityLabel: 'Session details',
      icon: { type: 'sfSymbol', name: 'info.circle' },
    })
  })

  it('swaps to the filled symbol while the card is open', () => {
    const item = detailsHeaderItemOf({ open: true, onToggle: () => undefined })
    expect(item).toMatchObject({ icon: { type: 'sfSymbol', name: 'info.circle.fill' } })
  })

  it('toggles on press', () => {
    let presses = 0
    const item = detailsHeaderItemOf({ open: false, onToggle: () => (presses += 1) })
    if (item.type !== 'button') throw new Error('expected a button item')
    item.onPress()
    expect(presses).toBe(1)
  })
})
