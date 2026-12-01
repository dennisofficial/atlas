import { describe, expect, it } from 'bun:test'

import { renameMenuItemOf } from '../rename-menu-item'

describe('renameMenuItemOf', () => {
  it('offers Rename with the pencil symbol', () => {
    expect(renameMenuItemOf()).toEqual({ label: 'Rename', systemImage: 'pencil' })
  })
})
