import { describe, expect, it } from 'bun:test'

import { ESessionChangeDomain } from '@dltech/atlas-protocol'

import { EChangeScope, scopeOfChange, widerScope } from '../change-scope'

const scopeOf = (domains?: ESessionChangeDomain[]): EChangeScope =>
  scopeOfChange({ sessionId: 's', ...(domains === undefined ? {} : { domains }) })

describe('change scope', () => {
  it('refreshes fully when a change names no domain', () => {
    expect(scopeOf()).toBe(EChangeScope.Full)
    expect(scopeOf([])).toBe(EChangeScope.Full)
  })

  it('maps each domain to the reads it can change', () => {
    expect(scopeOf([ESessionChangeDomain.Worktree])).toBe(EChangeScope.None)
    expect(scopeOf([ESessionChangeDomain.PullRequest])).toBe(EChangeScope.PullRequest)
    expect(scopeOf([ESessionChangeDomain.Record])).toBe(EChangeScope.Full)
  })

  it('takes the widest scope of several domains', () => {
    expect(scopeOf([ESessionChangeDomain.Worktree, ESessionChangeDomain.PullRequest])).toBe(
      EChangeScope.PullRequest,
    )
    expect(scopeOf([ESessionChangeDomain.PullRequest, ESessionChangeDomain.Record])).toBe(
      EChangeScope.Full,
    )
  })

  it('widens a pending scope and never narrows it', () => {
    expect(widerScope({ current: undefined, next: EChangeScope.None })).toBe(EChangeScope.None)
    expect(widerScope({ current: EChangeScope.Full, next: EChangeScope.PullRequest })).toBe(
      EChangeScope.Full,
    )
    expect(widerScope({ current: EChangeScope.PullRequest, next: EChangeScope.Full })).toBe(
      EChangeScope.Full,
    )
  })
})
