import { describe, expect, it } from 'bun:test'

import { pullRequestKeyOf } from '../pull-request-entry'

describe('pullRequestKeyOf', () => {
  it('keys the same pull request alike however the repo is spelled', () => {
    expect(pullRequestKeyOf({ repo: 'github.com/Owner/Atlas', number: 7 })).toBe('owner/atlas#7')
    expect(pullRequestKeyOf({ repo: 'not a repo', number: 7 })).toBe('not a repo#7')
  })
})
