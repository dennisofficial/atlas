import { describe, expect, it } from 'bun:test'

import { drawerReposOf } from '../drawer-repos'
import { EWorkKind, type ISessionEntry, type ISessionPartition } from '../session-groups'

const entry = (overrides: Partial<ISessionEntry> = {}): ISessionEntry => ({
  id: 'a',
  name: 'a',
  title: 'a',
  projectName: 'atlas',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  archivedAt: null,
  status: undefined,
  unread: false,
  routine: false,
  model: null,
  branch: null,
  work: { kind: EWorkKind.Branch, branch: null },
  children: [],
  ...overrides,
})

const pullRequestOf = (repo: string): ISessionEntry =>
  entry({
    work: {
      kind: EWorkKind.PullRequest,
      pullRequest: {
        repo,
        number: 7,
        url: `https://github.com/${repo}/pull/7`,
        state: 'open',
        checks: null,
        mergeable: true,
      },
    },
  })

const group = ({ repos, sessions }: { repos: readonly string[]; sessions: ISessionEntry[] }) => ({
  key: 'atlas',
  name: 'atlas',
  projectId: 'atlas',
  photoUrl: null,
  repos,
  unread: 0,
  sessions,
})

describe('drawerReposOf', () => {
  it('collects project, additional and pull-request repos, normalised and deduped', () => {
    const partition: ISessionPartition = {
      groups: [
        group({
          repos: ['dennisofficial/atlas', 'dennisofficial/atlas-docs'],
          sessions: [
            pullRequestOf('https://github.com/dennisofficial/atlas'),
            entry({
              children: [pullRequestOf('HannibalAI/lotus-maintainer')],
            }),
          ],
        }),
      ],
      archived: [group({ repos: [], sessions: [pullRequestOf('HannibalAI/lotus-marketing')] })],
    }
    expect(drawerReposOf({ partition })).toEqual([
      'dennisofficial/atlas',
      'dennisofficial/atlas-docs',
      'hannibalai/lotus-maintainer',
      'hannibalai/lotus-marketing',
    ])
  })

  it('answers nothing for a drawer with no repositories', () => {
    expect(
      drawerReposOf({
        partition: { groups: [group({ repos: [], sessions: [entry()] })], archived: [] },
      }),
    ).toEqual([])
  })
})
