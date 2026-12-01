import { describe, expect, it } from 'bun:test'

import { checksTallyOf } from '../pull-request-facts'

describe('checksTallyOf', () => {
  const entry = (over: Record<string, unknown>) =>
    ({
      repo: 'owner/atlas',
      number: 1,
      url: 'https://github.com/owner/atlas/pull/1',
      branch: 'topic',
      state: 'open',
      checksRunning: 0,
      checksPassed: 0,
      checksFailed: 0,
      checksExpected: undefined,
      checksState: undefined,
      mergeable: true,
      current: true,
      via: undefined,
      ...over,
    }) as Parameters<typeof checksTallyOf>[0]

  it('carries the count of required checks that have not reported yet', () => {
    expect(checksTallyOf(entry({ checksExpected: 2, checksPassed: 39 }))).toEqual({
      running: 0,
      passed: 39,
      failed: 0,
      expected: 2,
    })
  })

  it('falls back to one waiting check from the rollup state when no count is known', () => {
    expect(checksTallyOf(entry({ checksState: 'expected' }))).toEqual({
      running: 0,
      passed: 0,
      failed: 0,
      expected: 1,
    })
  })

  it('does not wait once a check has reported', () => {
    expect(checksTallyOf(entry({ checksState: 'pending', checksRunning: 1 }))).toEqual({
      running: 1,
      passed: 0,
      failed: 0,
      expected: 0,
    })
  })

  it('trusts a known count of nothing waiting over the rollup state', () => {
    expect(
      checksTallyOf(entry({ checksState: 'expected', checksExpected: 0, checksPassed: 2 })),
    ).toEqual({
      running: 0,
      passed: 2,
      failed: 0,
      expected: 0,
    })
  })

  it('has no tally at all without counts or rollup state', () => {
    expect(checksTallyOf(entry({}))).toBeUndefined()
    expect(checksTallyOf(entry({ checksState: 'success' }))).toBeUndefined()
  })
})
