import { describe, expect, it } from 'bun:test'

import { lastIssueOf } from '../claims'

describe('lastIssueOf', () => {
  it('returns the last error or warning the host logged', () => {
    const lines = [
      '{"severity":"warn","message":"first"}',
      '{"severity":"info","message":"fine"}',
      '{"severity":"error","message":"second"}',
      '{"severity":"info","message":"later"}',
    ]

    expect(lastIssueOf(lines)).toBe('{"severity":"error","message":"second"}')
  })

  it('says so when the host logged no error or warning', () => {
    expect(lastIssueOf(['{"severity":"info"}'])).toBe('no error or warning was logged')
  })
})
