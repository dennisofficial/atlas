import { describe, expect, test } from 'bun:test'

import { normalizedPrRepo, repoFullNameOf } from '../pr-repo'

describe('normalizedPrRepo', () => {
  test('lowercases an owner/name pair', () => {
    expect(normalizedPrRepo('DennisOfficial/Atlas')).toBe('dennisofficial/atlas')
  })

  test('strips a leading github.com/ in any case', () => {
    expect(normalizedPrRepo('github.com/Owner/Repo')).toBe('owner/repo')
    expect(normalizedPrRepo('GitHub.COM/Owner/Repo')).toBe('owner/repo')
  })

  test('keeps a github.com/ that is not a prefix', () => {
    expect(normalizedPrRepo('owner/github.com/repo')).toBe('owner/github.com/repo')
  })

  test('keeps a host that is not github.com', () => {
    expect(normalizedPrRepo('gitlab.com/Owner/Repo')).toBe('gitlab.com/owner/repo')
  })
})

describe('repoFullNameOf', () => {
  test('drops a leading lowercase github.com/', () => {
    expect(repoFullNameOf('github.com/Owner/Repo')).toBe('Owner/Repo')
  })

  test('keeps a bare owner/repo and its case', () => {
    expect(repoFullNameOf('Owner/Repo')).toBe('Owner/Repo')
  })

  test('keeps any other host, a github.com/ that is not a prefix, and a mixed-case host', () => {
    expect(repoFullNameOf('gitlab.com/owner/repo')).toBe('gitlab.com/owner/repo')
    expect(repoFullNameOf('owner/github.com/repo')).toBe('owner/github.com/repo')
    expect(repoFullNameOf('GitHub.com/owner/repo')).toBe('GitHub.com/owner/repo')
  })
})
