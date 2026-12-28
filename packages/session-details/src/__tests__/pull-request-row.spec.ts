import { describe, expect, it } from 'bun:test'

import type { PullRequestEntry } from '../pull-request-entry'
import { pullRequestRowOf } from '../pull-request-row'

const entryOf = (over: Partial<PullRequestEntry> = {}): PullRequestEntry => ({
  repo: 'o/r',
  number: 2,
  url: 'https://github.com/o/r/pull/2',
  branch: 'b2',
  state: 'open',
  checksRunning: 0,
  checksPassed: 1,
  checksFailed: 2,
  checksExpected: 0,
  checksState: undefined,
  mergeable: false,
  current: true,
  via: undefined,
  ...over,
})

describe('pullRequestRowOf', () => {
  it('tallies checks and flags conflicts of an open pull request', () => {
    const row = pullRequestRowOf(entryOf())
    expect(row.key).toBe('o/r#2')
    expect(row.label).toBe('#2')
    expect(row.checks).toEqual({ running: 0, passed: 1, failed: 2, expected: 0 })
    expect(row.conflicts).toBe(true)
  })

  it('hides checks and conflicts once merged or closed', () => {
    for (const state of ['merged', 'closed']) {
      const row = pullRequestRowOf(entryOf({ state }))
      expect(row.checks).toBeUndefined()
      expect(row.conflicts).toBe(false)
    }
  })

  it('flags conflicts on a draft', () => {
    expect(pullRequestRowOf(entryOf({ state: 'draft' })).conflicts).toBe(true)
  })

  it('leaves checks and conflicts out until they are known', () => {
    const row = pullRequestRowOf(
      entryOf({
        checksRunning: undefined,
        checksPassed: undefined,
        checksFailed: undefined,
        checksExpected: undefined,
        mergeable: undefined,
      }),
    )
    expect(row.checks).toBeUndefined()
    expect(row.conflicts).toBe(false)
  })

  it('labels a teammate row with its title, or nothing when untitled', () => {
    expect(pullRequestRowOf(entryOf({ via: { threadId: 'm', title: 'fix it' } })).via).toBe(
      'via fix it',
    )
    expect(pullRequestRowOf(entryOf({ via: { threadId: 'n', title: null } })).via).toBeUndefined()
  })

  it('carries the pull request title, or nothing when it is blank or unknown', () => {
    expect(pullRequestRowOf(entryOf({ title: 'Show PR names' })).title).toBe('Show PR names')
    expect(pullRequestRowOf(entryOf({ title: '  ' })).title).toBeUndefined()
    expect(pullRequestRowOf(entryOf()).title).toBeUndefined()
  })

  it('reads the queue flags as booleans', () => {
    const row = pullRequestRowOf(entryOf({ mergeQueued: true, autoMerge: undefined }))
    expect(row.mergeQueued).toBe(true)
    expect(row.autoMerge).toBe(false)
    expect(row.polled).toBe(false)
  })
})
