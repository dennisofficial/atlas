import { describe, expect, it } from 'bun:test'
import { ESessionStatus } from '@dltech/atlas-core'
import {
  EChangeFileStatus,
  type ChangedFile,
  type SessionStatusOutput,
} from '@dltech/atlas-protocol'

import { byteSizeLabel, changesSignalOf, diffKeyOf, hasDiffOf } from '../change-file'

const entry = (overrides: Partial<ChangedFile> = {}): ChangedFile => ({
  path: 'src/app.ts',
  oldPath: null,
  status: EChangeFileStatus.Modified,
  additions: 4,
  deletions: 2,
  binary: false,
  size: 120,
  baseHash: 'base-hash',
  currentHash: 'current-hash',
  ...overrides,
})

describe('diffKeyOf', () => {
  it('keys a diff by both sides and marks an absent side', () => {
    expect(diffKeyOf(entry())).toBe('base-hash:current-hash')
    expect(diffKeyOf(entry({ baseHash: null }))).toBe('-:current-hash')
  })
})

describe('hasDiffOf', () => {
  it('has a diff for a changed text file', () => {
    expect(hasDiffOf(entry())).toBe(true)
  })

  it('has no diff for a binary file, an image or a file that did not change', () => {
    expect(hasDiffOf(entry({ binary: true }))).toBe(false)
    expect(hasDiffOf(entry({ path: 'assets/logo.png' }))).toBe(false)
    expect(hasDiffOf(entry({ baseHash: null, currentHash: null }))).toBe(false)
  })
})

describe('byteSizeLabel', () => {
  it('sizes bytes, kilobytes and megabytes', () => {
    expect(byteSizeLabel(512)).toBe('512 B')
    expect(byteSizeLabel(12_700)).toBe('12.4 KB')
    expect(byteSizeLabel(3_145_728)).toBe('3.0 MB')
  })
})

describe('changesSignalOf', () => {
  it('changes with the session state and the time it started', () => {
    const status = (args: Pick<SessionStatusOutput, 'state' | 'since'>): SessionStatusOutput => ({
      ...args,
      lease: { epoch: 1, holderHostId: null, live: false },
    })
    expect(changesSignalOf(undefined)).toBe('no-status')
    expect(
      changesSignalOf(
        status({ state: ESessionStatus.Thinking, since: '2026-12-02T10:00:00.000Z' }),
      ),
    ).toBe('thinking:2026-12-02T10:00:00.000Z')
    expect(changesSignalOf(status({ state: ESessionStatus.Idle }))).toBe('idle:')
  })
})
