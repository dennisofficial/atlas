import { describe, expect, it } from 'bun:test'

import { ESessionRowAction, sessionRowActionsOf } from '../session-row-actions'

describe('sessionRowActionsOf', () => {
  it('offers Details, Rename and Archive on a live row', () => {
    const { actions } = sessionRowActionsOf({
      archived: false,
      onDetails: () => undefined,
      onRename: () => undefined,
      onArchive: () => undefined,
    })
    expect(actions).toEqual([
      { name: ESessionRowAction.Details, label: 'Details' },
      { name: ESessionRowAction.Rename, label: 'Rename' },
      { name: ESessionRowAction.Archive, label: 'Archive' },
    ])
  })

  it('offers Unarchive on an archived row', () => {
    const { actions } = sessionRowActionsOf({
      archived: true,
      onDetails: () => undefined,
      onRename: () => undefined,
      onArchive: () => undefined,
    })
    expect(actions).toEqual([
      { name: ESessionRowAction.Details, label: 'Details' },
      { name: ESessionRowAction.Rename, label: 'Rename' },
      { name: ESessionRowAction.Unarchive, label: 'Unarchive' },
    ])
  })

  it('offers nothing without a handler', () => {
    expect(sessionRowActionsOf({ archived: false }).actions).toEqual([])
  })

  it('runs the handler an action names', () => {
    const ran: string[] = []
    const { run } = sessionRowActionsOf({
      archived: true,
      onDetails: () => void ran.push('details'),
      onRename: () => void ran.push('rename'),
      onArchive: () => void ran.push('archive'),
    })
    run(ESessionRowAction.Details)
    run(ESessionRowAction.Rename)
    run(ESessionRowAction.Unarchive)
    run('unknown')
    expect(ran).toEqual(['details', 'rename', 'archive'])
  })
})
