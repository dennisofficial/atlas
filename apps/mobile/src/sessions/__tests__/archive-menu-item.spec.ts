import { describe, expect, it } from 'bun:test'

import { archiveMenuItemOf } from '../archive-menu-item'

describe('archiveMenuItemOf', () => {
  it('offers Archive for a live session', () => {
    expect(archiveMenuItemOf(false)).toEqual({ label: 'Archive', systemImage: 'archivebox' })
  })

  it('offers Unarchive for an archived session', () => {
    expect(archiveMenuItemOf(true)).toEqual({
      label: 'Unarchive',
      systemImage: 'tray.and.arrow.up',
    })
  })
})
