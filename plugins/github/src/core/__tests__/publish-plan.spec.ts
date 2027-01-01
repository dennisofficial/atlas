import { describe, expect, it } from 'bun:test'

import { parseCommitLog, publishPlanOf, type PublishCommit } from '../publish-plan'

const commit = (sha: string, overrides: Partial<PublishCommit> = {}): PublishCommit => ({
  sha,
  tree: `tree-${sha}`,
  parents: ['base'],
  message: `message ${sha}`,
  ...overrides,
})

describe('publishPlanOf', () => {
  it('creates every local commit when the remote has none of its own', () => {
    const local = [commit('a'), commit('b', { parents: ['a'] })]

    expect(publishPlanOf({ local, remoteOnly: [] })).toEqual({
      moved: false,
      published: new Map(),
      pending: local,
    })
  })

  it('reuses the published twins of local commits, through their rewritten parents', () => {
    const local = [
      commit('a'),
      commit('b', { parents: ['a'] }),
      commit('c', { parents: ['b', 'main'] }),
    ]
    const remoteOnly = [
      commit('A', { tree: 'tree-a', message: 'message a' }),
      commit('B', { tree: 'tree-b', message: 'message b', parents: ['A'] }),
    ]

    expect(publishPlanOf({ local, remoteOnly })).toEqual({
      moved: false,
      published: new Map([
        ['a', 'A'],
        ['b', 'B'],
      ]),
      pending: [local[2]!],
    })
  })

  it('says the branch moved when the remote has a commit with no local twin', () => {
    const remoteOnly = [commit('X')]

    expect(publishPlanOf({ local: [commit('a')], remoteOnly })).toEqual({ moved: true })
    expect(publishPlanOf({ local: [], remoteOnly })).toEqual({ moved: true })
  })

  it('does not take a commit with the same tree and message on another parent for a twin', () => {
    const remoteOnly = [commit('A', { tree: 'tree-a', message: 'message a', parents: ['other'] })]

    expect(publishPlanOf({ local: [commit('a')], remoteOnly })).toEqual({ moved: true })
  })
})

describe('parseCommitLog', () => {
  it('reads the parents and the whole message of each commit', () => {
    const log = 'a\0t1\0p1\0subject\n\nbody\n\0\nb\0t2\0p2 p3\0merge\n\0'

    expect(parseCommitLog(log)).toEqual([
      { sha: 'a', tree: 't1', parents: ['p1'], message: 'subject\n\nbody' },
      { sha: 'b', tree: 't2', parents: ['p2', 'p3'], message: 'merge' },
    ])
  })

  it('reads nothing from an empty log', () => {
    expect(parseCommitLog('')).toEqual([])
  })
})
