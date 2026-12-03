import { describe, expect, it } from 'bun:test'

import { ESessionDisplay } from '@dltech/atlas-client/stream'

import { EWorkKind, type ISessionEntry, type SessionWork } from '../session-groups'
import { teammateRowsOf } from '../session-family-model'

const entryOf = ({
  id,
  children = [],
  work = { kind: EWorkKind.Branch, branch: null },
}: {
  id: string
  children?: ISessionEntry[]
  work?: SessionWork
}): ISessionEntry => ({
  id,
  name: id,
  title: `${id} title`,
  projectName: 'atlas',
  createdAt: '2026-12-02T10:00:00.000Z',
  updatedAt: '2026-12-02T11:00:00.000Z',
  archivedAt: null,
  status: ESessionDisplay.Idle,
  unread: false,
  routine: false,
  model: null,
  branch: null,
  work,
  children,
})

const merged: SessionWork = {
  kind: EWorkKind.PullRequest,
  pullRequest: {
    repo: 'dennisofficial/atlas',
    number: 3444,
    url: 'https://github.com/dennisofficial/atlas/pull/3444',
    state: 'merged',
    checks: { running: 0, passed: 14, failed: 0 },
    mergeable: true,
  },
}

describe('teammateRowsOf', () => {
  const session = entryOf({
    id: 'main',
    children: [
      entryOf({ id: 'mate', work: merged, children: [entryOf({ id: 'deep' })] }),
      entryOf({ id: 'other' }),
    ],
  })
  const rows = teammateRowsOf(session)

  it('lists every teammate below the session, depth first', () => {
    expect(rows.map((row) => row.entry.id)).toEqual(['mate', 'deep', 'other'])
  })

  it('carries the pull request of a teammate with its state and checks', () => {
    const pullRequest = rows[0]?.pullRequest
    expect(pullRequest?.number).toBe(3444)
    expect(pullRequest?.state).toBe('merged')
    expect(pullRequest?.checksPassed).toBe(14)
    expect(rows[0]?.meta).toBeUndefined()
  })

  it('names the parent of a nested teammate and says when it has no pull request', () => {
    expect(rows[1]?.meta).toBe('Teammate of mate title, no pull requests')
    expect(rows[2]?.meta).toBe('No pull requests')
  })

  it('is empty for a session with no teammates', () => {
    expect(teammateRowsOf(entryOf({ id: 'solo' }))).toEqual([])
  })
})
