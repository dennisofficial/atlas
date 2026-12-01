import { describe, expect, it } from 'bun:test'

import { pullRequestKeyOf, repoIdentityOf } from '../pull-request-entry'

describe('repoIdentityOf', () => {
  it('reads owner and name from every spelling of a GitHub repo', () => {
    for (const repo of [
      'Owner/Atlas',
      'github.com/owner/atlas',
      'git@github.com:owner/atlas.git',
      'https://github.com/owner/atlas/',
    ]) {
      expect(repoIdentityOf(repo)).toBe('owner/atlas')
    }
  })

  it('rejects another host and anything that is not a repo', () => {
    expect(repoIdentityOf('https://gitlab.com/owner/atlas')).toBeUndefined()
    expect(repoIdentityOf('atlas')).toBeUndefined()
  })
})

describe('pullRequestKeyOf', () => {
  it('keys the same pull request alike however the repo is spelled', () => {
    expect(pullRequestKeyOf({ repo: 'github.com/Owner/Atlas', number: 7 })).toBe('owner/atlas#7')
    expect(pullRequestKeyOf({ repo: 'not a repo', number: 7 })).toBe('not a repo#7')
  })
})
