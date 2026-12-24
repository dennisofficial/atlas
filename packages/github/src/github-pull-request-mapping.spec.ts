import { describe, expect, it } from 'bun:test'
import { EPrState } from '@dltech/atlas-core'
import {
  pullRequestCacheFieldsOf,
  pullRequestStateOf,
  type RestCheckRun,
  type RestPullRequest,
} from './github-pull-request-mapping'

const pull = (over: Partial<RestPullRequest>): RestPullRequest => ({
  number: 42,
  title: 'add the thing',
  html_url: 'https://github.com/compai/app/pull/42',
  state: 'open',
  draft: false,
  merged_at: null,
  updated_at: '2026-11-18T00:00:00Z',
  mergeable: null,
  mergeable_state: 'unknown',
  head: {
    ref: 'dennis/add-the-thing',
    sha: 'abc123',
    repo: { full_name: 'compai/app' },
  },
  base: { ref: 'main' },
  ...over,
})

describe('pullRequestStateOf', () => {
  it('maps the REST state pair onto the four states the client knows', () => {
    expect(pullRequestStateOf(pull({}))).toBe(EPrState.Open)
    expect(pullRequestStateOf(pull({ draft: true }))).toBe(EPrState.Draft)
    expect(pullRequestStateOf(pull({ state: 'closed', merged_at: '2026-09-21T00:00:00Z' }))).toBe(
      EPrState.Merged,
    )
    expect(pullRequestStateOf(pull({ state: 'closed' }))).toBe(EPrState.Closed)
  })

  it('reads a draft that was closed or merged as closed or merged', () => {
    const closedDraft = pull({ state: 'closed', draft: true })

    expect(pullRequestStateOf(closedDraft)).toBe(EPrState.Closed)
    expect(pullRequestStateOf({ ...closedDraft, merged_at: '2026-09-21T00:00:00Z' })).toBe(
      EPrState.Merged,
    )
  })
})

const run = (over: Partial<RestCheckRun>): RestCheckRun => ({
  id: 1,
  name: 'build',
  status: 'completed',
  conclusion: 'success',
  started_at: '2026-11-02T04:25:00Z',
  completed_at: null,
  ...over,
})

describe('pullRequestCacheFieldsOf', () => {
  it('tallies check runs by outcome and leaves skipped and neutral out', () => {
    const fields = pullRequestCacheFieldsOf({
      pull: pull({ mergeable: true, mergeable_state: 'clean' }),
      checkRuns: [
        run({ name: 'a', status: 'in_progress', conclusion: null }),
        run({ name: 'b' }),
        run({ name: 'c', conclusion: 'neutral' }),
        run({ name: 'd', conclusion: 'skipped' }),
        run({ name: 'e', conclusion: 'failure' }),
        run({ name: 'f', conclusion: 'cancelled' }),
      ],
      statuses: [],
    })

    expect(fields).toMatchObject({
      checksRunning: 1,
      checksPassed: 1,
      checksFailed: 2,
      mergeable: true,
      headBranch: 'dennis/add-the-thing',
    })
  })

  it('counts a re-run once, by its newest attempt', () => {
    const fields = pullRequestCacheFieldsOf({
      pull: pull({}),
      checkRuns: [
        run({ id: 1, conclusion: 'cancelled', started_at: '2026-11-02T04:25:00Z' }),
        run({ id: 2, conclusion: 'success', started_at: '2026-11-02T04:26:00Z' }),
      ],
      statuses: [],
    })

    expect(fields).toMatchObject({
      checksRunning: 0,
      checksPassed: 1,
      checksFailed: 0,
    })
  })

  it('reads a head whose checks were all skipped as nothing running, passed or failed', () => {
    const fields = pullRequestCacheFieldsOf({
      pull: pull({}),
      checkRuns: [run({ name: 'release', conclusion: 'skipped' })],
      statuses: [],
    })

    expect(fields).toMatchObject({
      checksRunning: 0,
      checksPassed: 0,
      checksFailed: 0,
    })
  })

  it('keeps only the latest commit status per context', () => {
    const fields = pullRequestCacheFieldsOf({
      pull: pull({}),
      checkRuns: [],
      statuses: [
        {
          id: 300,
          context: 'ci/build',
          state: 'success',
          created_at: '2026-11-02T04:25:00Z',
          updated_at: '2026-11-02T04:25:00Z',
        },
        {
          id: 200,
          context: 'ci/build',
          state: 'pending',
          created_at: '2026-11-02T04:20:00Z',
          updated_at: '2026-11-02T04:20:00Z',
        },
        {
          id: 400,
          context: 'deploy',
          state: 'failure',
          created_at: '2026-11-02T04:25:00Z',
          updated_at: '2026-11-02T04:25:00Z',
        },
      ],
    })

    expect(fields).toMatchObject({
      checksRunning: 0,
      checksPassed: 1,
      checksFailed: 1,
    })
  })

  it('ranks two statuses one context posted in the same second by their id', () => {
    const status = (over: { id: number; state: string }) => ({
      context: 'ci/build',
      created_at: '2026-11-02T04:25:00Z',
      updated_at: '2026-11-02T04:25:00Z',
      ...over,
    })
    const fields = pullRequestCacheFieldsOf({
      pull: pull({}),
      checkRuns: [],
      statuses: [status({ id: 7, state: 'failure' }), status({ id: 9, state: 'success' })],
    })

    expect(fields).toMatchObject({
      checksRunning: 0,
      checksPassed: 1,
      checksFailed: 0,
    })
  })

  it('counts a check name once per app that reports it', () => {
    const fields = pullRequestCacheFieldsOf({
      pull: pull({}),
      checkRuns: [
        run({ id: 1, name: 'build', app: { slug: 'actions' } }),
        run({ id: 2, name: 'build', app: { slug: 'other' }, conclusion: 'failure' }),
      ],
      statuses: [],
    })

    expect(fields).toMatchObject({
      checksRunning: 0,
      checksPassed: 1,
      checksFailed: 1,
    })
  })
})
