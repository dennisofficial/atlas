import { describe, expect, it } from 'bun:test'

import {
  ARCHIVE_UNDO_MS,
  archiveUndoOf,
  undoAfterRestoreOf,
  undoRemainingMsOf,
} from '../archive-undo'

const entry = { id: 'ses_a', title: 'Fix CI' }
const undo = archiveUndoOf({ entry, reopens: true, now: 1_000 })

describe('archiveUndoOf', () => {
  it('offers the undo for eight seconds, as web does', () => {
    expect(undo).toEqual({ entry, reopens: true, until: 9_000 })
    expect(ARCHIVE_UNDO_MS).toBe(8_000)
  })
})

describe('undoRemainingMsOf', () => {
  it('counts down to the end of the window', () => {
    expect(undoRemainingMsOf({ undo, now: 3_000 })).toBe(6_000)
  })

  it('never goes below zero', () => {
    expect(undoRemainingMsOf({ undo, now: 20_000 })).toBe(0)
  })
})

describe('undoAfterRestoreOf', () => {
  it('drops the undo when its session is restored another way', () => {
    expect(undoAfterRestoreOf({ undo, sessionId: 'ses_a' })).toBeNull()
  })

  it('keeps the undo when another session is restored', () => {
    expect(undoAfterRestoreOf({ undo, sessionId: 'ses_b' })).toBe(undo)
  })

  it('stays empty with no undo', () => {
    expect(undoAfterRestoreOf({ undo: null, sessionId: 'ses_a' })).toBeNull()
  })
})
