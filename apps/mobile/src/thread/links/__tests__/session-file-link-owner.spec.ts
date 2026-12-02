import { describe, expect, it } from 'bun:test'

import { ownsSessionFileLinks } from '../session-file-link-owner'

describe('ownsSessionFileLinks', () => {
  it('lets a row from this session use the live file link handler', () => {
    expect(ownsSessionFileLinks({ senderSessionId: undefined, sessionId: 'ses_own' })).toBe(true)
    expect(ownsSessionFileLinks({ senderSessionId: 'ses_own', sessionId: 'ses_own' })).toBe(true)
  })

  it('withholds the live handler from a row relayed from another session', () => {
    expect(ownsSessionFileLinks({ senderSessionId: null, sessionId: 'ses_own' })).toBe(false)
    expect(ownsSessionFileLinks({ senderSessionId: 'ses_peer', sessionId: 'ses_own' })).toBe(false)
  })
})
