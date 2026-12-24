import { describe, expect, it } from 'bun:test'
import { parseHookRepoParam } from './github-pr-payload'

describe('parseHookRepoParam', () => {
  it('parses owner/repo', () => {
    expect(parseHookRepoParam({ repo: 'compai/app' })).toBe('compai/app')
  })

  it('decodes an encoded slash', () => {
    expect(parseHookRepoParam({ repo: 'compai%2Fapp' })).toBe('compai/app')
  })

  it('rejects anything that is not owner/repo', () => {
    expect(parseHookRepoParam({ repo: 'compai' })).toBeNull()
    expect(parseHookRepoParam({ repo: 'a/b/c' })).toBeNull()
    expect(parseHookRepoParam({ repo: '/app' })).toBeNull()
  })
})
