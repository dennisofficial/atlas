import { ESessionFileLinkKind } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { latestFileTargetOf, snapshotFileHrefOf } from '../snapshot-link'

describe('snapshotFileHrefOf', () => {
  it('routes a saved copy to the native session file viewer with its upload id', () => {
    expect(
      snapshotFileHrefOf({ sessionId: 'ses_1', snapshot: { uploadId: 'up_9', name: 'report.md' } }),
    ).toEqual({
      pathname: '/session-file',
      params: { id: 'ses_1', title: 'report.md', snapshot: 'up_9', name: 'report.md' },
    })
  })

  it('carries the same-session source so the viewer can offer the latest copy', () => {
    expect(
      snapshotFileHrefOf({
        sessionId: 'ses_1',
        snapshot: { uploadId: 'up_9', name: 'report.md', source: 'artifacts/report.md' },
      }).params,
    ).toEqual({
      id: 'ses_1',
      title: 'report.md',
      snapshot: 'up_9',
      name: 'report.md',
      source: 'artifacts/report.md',
    })
  })
})

describe('latestFileTargetOf', () => {
  it('resolves a context source inside its own session', () => {
    expect(
      latestFileTargetOf({
        source: '$ATLAS_CONTEXT_DIR/artifacts/report.md',
        sessionId: 'ses_1',
        checkouts: [],
      }),
    ).toEqual({ kind: ESessionFileLinkKind.Context, path: 'artifacts/report.md' })
  })

  it('resolves a checkout path against the newest checkout', () => {
    expect(
      latestFileTargetOf({
        source: 'src/app.ts',
        sessionId: 'ses_1',
        checkouts: [
          { id: 'new', path: '/work/new', updatedAt: 2 },
          { id: 'old', path: '/work/old', updatedAt: 1 },
        ],
      }),
    ).toEqual({ kind: ESessionFileLinkKind.Workspace, checkoutId: 'new', path: 'src/app.ts' })
  })

  it('refuses a source of another session and a missing source', () => {
    expect(
      latestFileTargetOf({
        source: '/sessions/ses_other/context/notes.md',
        sessionId: 'ses_1',
        checkouts: [],
      }),
    ).toBeUndefined()
    expect(latestFileTargetOf({ source: undefined, sessionId: 'ses_1', checkouts: [] })).toBe(
      undefined,
    )
  })
})
