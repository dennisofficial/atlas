import { describe, expect, it } from 'bun:test'

import { EPullRequestStateWire, type GithubPrState, type PrStateWire } from '@dltech/atlas-wire/web'

import { threadOf } from '@/features/shell/__tests__/fixtures'

import { prStateWireOfApi } from '../pr-state-of-api'
import { pullRequestEntriesOf } from '../pull-request-entries'
import { pullRequestListOf } from '../pull-request-rows'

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

const podState = (over: Partial<PrStateWire> = {}): PrStateWire => ({
  repo: 'o/r',
  number: 760,
  url: 'https://github.com/o/r/pull/760',
  branch: 'dennis/fix',
  state: EPullRequestStateWire.Open,
  checksRunning: 0,
  checksPassed: 9,
  checksFailed: 0,
  mergeable: null,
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

  it('carries the api rollup state and polled marker', () => {
    const state = prStateWireOfApi(apiState({ checksState: 'expected', polled: true }))
    expect(state?.checksState).toBe('expected')
    expect(state?.polled).toBe(true)
  })

  it('leaves a pull request the api does not call polled unmarked', () => {
    expect(prStateWireOfApi(apiState())?.polled).toBeUndefined()
  })
})

describe('parked pod pull request row', () => {
  it('shows a checks tally from api states when the pod reports none', () => {
    const thread = threadOf({
      id: 't',
      pullRequests: [
        {
          number: 760,
          url: 'https://github.com/o/r/pull/760',
          repo: 'o/r',
          branch: 'dennis/fix',
        },
      ],
    })
    const states = [podState({ checksFailed: 2 })]
    const list = pullRequestListOf({ thread, states })
    expect(list.rows[0]?.checks).toEqual({ running: 0, passed: 9, failed: 2, expected: 0 })
  })
})
