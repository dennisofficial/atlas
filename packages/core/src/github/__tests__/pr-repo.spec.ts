import { describe, expect, test } from 'bun:test'

import { normalizedPrRepo } from '../pr-repo'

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
