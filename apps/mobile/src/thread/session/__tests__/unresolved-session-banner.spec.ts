import { describe, expect, it } from 'bun:test'

import { MISSING_NOTICE, RESOLVING_NOTICE, unresolvedNoticeOf } from '../unresolved-session-notice'
import { ESummaryState } from '../use-resolved-session-summary'

describe('unresolvedNoticeOf', () => {
  it('says it is still looking while the lookup runs', () => {
    expect(unresolvedNoticeOf(ESummaryState.Resolving)).toBe(RESOLVING_NOTICE)
  })

  it('says the session could not be found once the lookup ends without one', () => {
    expect(unresolvedNoticeOf(ESummaryState.Missing)).toBe(MISSING_NOTICE)
  })

  it('never claims the session is active', () => {
    expect(unresolvedNoticeOf(ESummaryState.Missing)).not.toContain('archived')
    expect(RESOLVING_NOTICE).not.toContain('fresh sandbox')
  })
})
