import { describe, expect, it } from 'bun:test'

import { ERightTab, tabLabel } from '../right-tab'

describe('tabLabel', () => {
  it('names every tab', () => {
    expect(tabLabel({ tab: ERightTab.Preview })).toBe('Preview')
    expect(tabLabel({ tab: ERightTab.Terminal })).toBe('Terminal')
    expect(tabLabel({ tab: ERightTab.Details })).toBe('Details')
  })
})
