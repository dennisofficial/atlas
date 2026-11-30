import { describe, expect, it } from 'bun:test'

import type { RecordEventBody } from '@dltech/atlas-core'

import { branchRowsOf } from '../src/session-view-ops'
import { mint, SESSION } from '../src/testing/conformance/support'

const observed = (head: string): RecordEventBody => ({
  type: 'branches-observed',
  repo: '/work',
  head,
  base: 'main',
  branches: [{ name: head, sha: 'abc' }],
  worktrees: [],
  remotes: [{ name: 'origin', url: 'https://github.com/o/r.git' }],
})

describe('branchRowsOf', () => {
  it('yields one row per branch, first seen, however often a long log observes it', () => {
    const bodies = Array.from({ length: 2000 }, (_, index) =>
      observed(index % 2 === 0 ? 'topic' : 'other'),
    )
    const events = mint({ bodies, epoch: 1 })

    const rows = branchRowsOf({ sessionId: SESSION, events })

    expect(rows.map((row) => [row.headRepo, row.branch, row.firstSeenSeq])).toEqual([
      ['o/r', 'topic', 1],
      ['o/r', 'other', 2],
    ])
  })
})
