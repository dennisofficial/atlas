import { describe, expect, it } from 'bun:test'
import { EChangeFileStatus, type ChangedFile, type SessionViewOutput } from '@dltech/atlas-protocol'
import type { CheckoutChanges } from '@dltech/atlas-session-details'

import { changesFailureTextOf, changesSectionOf } from '../changes-model'

const now = new Date(2026, 11, 2, 15, 0, 0).getTime()
const snapshotAt = new Date(2026, 11, 2, 14, 32, 0).getTime()

const fileOf = (overrides: Partial<ChangedFile> = {}): ChangedFile => ({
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

const checkoutOf = (args: {
  id: string
  worktreePath: string
  updatedAt?: number
  files?: readonly ChangedFile[]
}): CheckoutChanges => ({
  checkoutId: args.id,
  repo: 'owner/atlas',
  worktreePath: args.worktreePath,
  base: 'main',
  updatedAt: args.updatedAt ?? snapshotAt,
  files: [...(args.files ?? [fileOf()])],
})

const viewOf = (
  overrides: Partial<SessionViewOutput['checkouts']> = {},
): SessionViewOutput['checkouts'] => ({
  repos: [],
  primary: null,
  ...overrides,
})

describe('changesSectionOf', () => {
  it('has no groups without a checkout', () => {
    expect(changesSectionOf({ checkouts: [], viewCheckouts: viewOf(), live: false, now })).toEqual({
      files: 0,
      added: 0,
      removed: 0,
      showLabels: false,
      groups: [],
    })
  })

  it('lists one group without a label, with its snapshot and totals', () => {
    const section = changesSectionOf({
      checkouts: [checkoutOf({ id: 'co-1', worktreePath: '/work/atlas' })],
      viewCheckouts: viewOf(),
      live: false,
      now,
    })
    expect(section.files).toBe(1)
    expect(section.added).toBe(4)
    expect(section.removed).toBe(2)
    expect(section.showLabels).toBe(false)
    expect(section.groups).toHaveLength(1)
    expect(section.groups[0]?.label).toBeUndefined()
    expect(section.groups[0]?.snapshot).toBe('as of 14:32')
    expect(section.groups[0]?.rows[0]).toEqual({
      key: 'src/app.ts',
      path: 'src/app.ts',
      title: 'app.ts',
      meta: 'src',
      status: EChangeFileStatus.Modified,
      added: 4,
      removed: 2,
    })
  })

  it('says a live snapshot is live', () => {
    const section = changesSectionOf({
      checkouts: [checkoutOf({ id: 'co-1', worktreePath: '/work/atlas' })],
      viewCheckouts: viewOf(),
      live: true,
      now,
    })
    expect(section.groups[0]?.snapshot).toBe('live')
  })

  it('names the old path of a renamed file and leaves a root file without a meta', () => {
    const section = changesSectionOf({
      checkouts: [
        checkoutOf({
          id: 'co-1',
          worktreePath: '/work/atlas',
          files: [
            fileOf({ path: 'src/app.ts', oldPath: 'src/server.ts' }),
            fileOf({ path: 'README.md' }),
          ],
        }),
      ],
      viewCheckouts: viewOf(),
      live: false,
      now,
    })
    expect(section.groups[0]?.rows.map((row) => row.meta)).toEqual([
      'renamed from src/server.ts',
      undefined,
    ])
  })

  it('puts the primary checkout first and labels every group with two checkouts', () => {
    const section = changesSectionOf({
      checkouts: [
        checkoutOf({ id: 'co-sub', worktreePath: '/work/sub' }),
        checkoutOf({ id: 'co-main', worktreePath: '/work/atlas' }),
      ],
      viewCheckouts: viewOf({
        repos: [
          {
            repo: 'owner/atlas',
            base: 'main',
            head: 'dennis/main',
            branches: [
              { name: 'dennis/main', sha: 'abc123', worktreePath: '/work/atlas' },
              { name: 'dennis/sub', sha: 'def456', worktreePath: '/work/sub' },
            ],
          },
        ],
        primary: { repo: 'owner/atlas', branch: 'dennis/main' },
      }),
      live: false,
      now,
    })
    expect(section.showLabels).toBe(true)
    expect(section.groups.map((group) => group.checkoutId)).toEqual(['co-main', 'co-sub'])
    expect(section.groups.map((group) => group.label)).toEqual([
      'owner/atlas, dennis/main',
      'owner/atlas, dennis/sub',
    ])
  })
})

describe('changesSectionOf totals', () => {
  it('counts the files of every listed checkout', () => {
    const section = changesSectionOf({
      checkouts: [
        checkoutOf({ id: 'co-main', worktreePath: '/work/atlas', files: [] }),
        checkoutOf({
          id: 'co-sub',
          worktreePath: '/work/sub',
          files: [fileOf({ additions: 20, deletions: 5 })],
        }),
      ],
      viewCheckouts: viewOf({
        repos: [
          {
            repo: 'owner/atlas',
            base: 'main',
            head: 'dennis/main',
            branches: [
              { name: 'dennis/main', sha: 'abc123', worktreePath: '/work/atlas' },
              { name: 'dennis/sub', sha: 'def456', worktreePath: '/work/sub' },
            ],
          },
        ],
        primary: { repo: 'owner/atlas', branch: 'dennis/main' },
      }),
      live: false,
      now,
    })
    expect({ files: section.files, added: section.added, removed: section.removed }).toEqual({
      files: 1,
      added: 20,
      removed: 5,
    })
    expect(section.groups.map((group) => group.checkoutId)).toEqual(['co-sub'])
  })
})

describe('changesFailureTextOf', () => {
  it('names missing change storage', () => {
    expect(changesFailureTextOf({ message: 'anything', unavailable: true })).toBe(
      'Change storage is unavailable',
    )
    expect(changesFailureTextOf({ message: 'the read failed', unavailable: false })).toBe(
      'the read failed',
    )
  })
})
