import { describe, expect, it } from 'bun:test'

import type { FolderSyncResult } from '@dltech/atlas-protocol'

import { ROUTINE_FOLDER_SLOT, ROUTINE_NOTES_SLOT, routineFolderNoticesOf } from '../notices'

const answerOf = (answer: Partial<FolderSyncResult> = {}): FolderSyncResult => ({
  pulled: true,
  failure: null,
  conflicts: [],
  unsaved: [],
  notes: null,
  ...answer,
})

const statusOf = (answer: Partial<FolderSyncResult>): string =>
  routineFolderNoticesOf(answerOf(answer)).find(({ slot }) => slot === ROUTINE_FOLDER_SLOT)
    ?.content ?? 'missing'

describe('routineFolderNoticesOf', () => {
  it('gives only an empty status when there is nothing to tell, which retires an older one', () => {
    expect(routineFolderNoticesOf(answerOf())).toEqual([{ slot: ROUTINE_FOLDER_SLOT, content: '' }])
  })

  it('carries the notes of earlier runs', () => {
    const notices = routineFolderNoticesOf(answerOf({ notes: 'use bun' }))
    expect(notices[0]?.slot).toBe(ROUTINE_NOTES_SLOT)
    expect(notices[0]?.content).toContain('use bun')
  })

  it('names both files of a conflict and what to do with them', () => {
    const conflicts = [{ path: 'NOTES.md', other: 'NOTES.other-run-abcdef01.md' }]
    const status = statusOf({ conflicts })
    expect(status).toContain('- NOTES.md: the version of the other run is NOTES.other-run-abcdef01')
    expect(status).toContain('delete the other file')
  })

  it('names each unsaved file with the reason, and counts the rest', () => {
    const unsaved = Array.from({ length: 25 }, (_, index) => ({
      path: `f${index}`,
      reason: 'a symbolic link is not saved',
    }))
    const status = statusOf({ unsaved })
    expect(status).toContain('- f0: a symbolic link is not saved')
    expect(status).toContain('- and 5 more')
  })

  it('says that the folder can be incomplete when it could not be read', () => {
    expect(statusOf({ failure: 'R2 is down' })).toContain('could not read')
  })
})
