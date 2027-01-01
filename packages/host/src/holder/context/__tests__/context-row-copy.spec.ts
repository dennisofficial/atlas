import { EContextFileKind } from '@dltech/atlas-core'
import type { ContextFileRow } from '@dltech/atlas-control'
import { describe, expect, it } from 'bun:test'

import { CONTEXT_ROWS_MAX_AGE_MS, ContextRowCopy } from '../context-row-copy'
import { NOW, SESSION } from './context-mirror-fs'

const NOTES: ContextFileRow = {
  path: 'notes.md',
  digest: 'digest-notes',
  size: 3,
  mime: 'text/markdown',
  kind: EContextFileKind.Text,
  mtimeMs: NOW,
  updatedAt: NOW,
}

const remembered = {
  path: NOTES.path,
  size: NOTES.size,
  mime: NOTES.mime,
  kind: NOTES.kind,
  mtimeMs: NOTES.mtimeMs,
}

const copyOf = () => {
  const state = { at: NOW, reads: 0, stored: [NOTES], failing: false }
  const copy = new ContextRowCopy({
    sessionId: SESSION,
    plane: {
      listContextFiles: async () => {
        state.reads += 1
        if (state.failing) throw new Error('the database is gone')
        return state.stored
      },
    },
    now: () => state.at,
  })
  return { copy, state }
}

describe('ContextRowCopy', () => {
  it('reads the rows once and keeps only what the mirror needs', async () => {
    const { copy, state } = copyOf()

    const first = await copy.read()
    const second = await copy.read()

    expect(state.reads).toBe(1)
    expect(first.remembered).toBe(false)
    expect(second.remembered).toBe(true)
    expect([...second.byPath.values()]).toEqual([remembered])
  })

  it('reads again once the last full read is older than the limit', async () => {
    const { copy, state } = copyOf()
    await copy.read()

    state.at = NOW + CONTEXT_ROWS_MAX_AGE_MS
    expect((await copy.read()).remembered).toBe(true)
    state.at += 1
    expect((await copy.read()).remembered).toBe(false)

    expect(state.reads).toBe(2)
  })

  it('counts the age from the last full read, not from the last use or write', async () => {
    const { copy, state } = copyOf()
    await copy.read()
    state.at = NOW + CONTEXT_ROWS_MAX_AGE_MS
    await copy.read()
    copy.written({ ...NOTES, size: 4 })

    state.at += 1

    expect((await copy.read()).remembered).toBe(false)
  })

  it('takes over the writes and removals the mirror made', async () => {
    const { copy } = copyOf()
    await copy.read()

    copy.written({ ...NOTES, path: 'new.md', size: 9 })
    copy.removed(['notes.md'])

    const { byPath } = await copy.read()
    expect([...byPath.values()]).toEqual([{ ...remembered, path: 'new.md', size: 9 }])
  })

  it('reads again after it is told to forget', async () => {
    const { copy, state } = copyOf()
    await copy.read()

    copy.forget()
    copy.written(NOTES)

    expect((await copy.read()).remembered).toBe(false)
    expect(state.reads).toBe(2)
  })

  it('keeps no copy when a full read fails', async () => {
    const { copy, state } = copyOf()
    await copy.read()
    state.at = NOW + CONTEXT_ROWS_MAX_AGE_MS + 1
    state.failing = true
    await expect(copy.read()).rejects.toThrow('the database is gone')

    state.failing = false
    state.at = NOW

    expect((await copy.read()).remembered).toBe(false)
  })
})
