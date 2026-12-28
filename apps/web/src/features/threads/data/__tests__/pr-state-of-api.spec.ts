import { describe, expect, it } from 'bun:test'

import { EPullRequestStateWire, type GithubPrState } from '@dltech/atlas-wire/web'

import { threadOf } from '@/features/shell/__tests__/fixtures'

import { prStateWireOfApi } from '../pr-state-of-api'
import { pullRequestEntriesOf } from '../pull-request-entries'

const apiState = (over: Partial<GithubPrState> = {}): GithubPrState => ({
  repoFullName: 'o/r',
  prNumber: 760,
  title: 'fix',
  url: 'https://github.com/o/r/pull/760',
  state: 'open',
  headBranch: 'dennis/fix',
  headSha: 'abc',
  checksRunning: 1,
  checksPassed: 5,
  checksFailed: 2,
  mergeable: true,
  version: 1,
  updatedAt: '2026-10-29T00:00:00.000Z',
  ...over,
})

describe('prStateWireOfApi', () => {
  it('maps the api dto onto the pod wire shape', () => {
    expect(prStateWireOfApi(apiState())).toEqual({
      repo: 'o/r',
      number: 760,
      title: 'fix',
      url: 'https://github.com/o/r/pull/760',
      branch: 'dennis/fix',
      state: EPullRequestStateWire.Open,
      checksRunning: 1,
      checksPassed: 5,
      checksFailed: 2,
      mergeable: true,
    })
  })

  it('carries an actual API title onto a newly branch-discovered sidebar PR', () => {
    const state = prStateWireOfApi(apiState({ title: 'Newly discovered PR' }))
    const thread = threadOf({
      id: 't',
      repo: 'o/r',
      worktree: { path: '/w', branch: 'dennis/fix' },
    })
    const entries = pullRequestEntriesOf({
      thread,
      states: state === undefined ? [] : [state],
    })
    expect(entries).toHaveLength(1)
    expect(entries[0]?.title).toBe('Newly discovered PR')
  })

  it('drops states the wire does not know', () => {
    expect(prStateWireOfApi(apiState({ state: 'weird' }))).toBeUndefined()
  })
})
