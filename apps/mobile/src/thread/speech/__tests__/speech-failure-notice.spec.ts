import { ESpeechFailure } from '@dltech/atlas-client/speech'
import { describe, expect, it } from 'bun:test'

import { speechFailureNoticeOf } from '../speech-failure-notice'

describe('speechFailureNoticeOf', () => {
  it('offers the gateway key screen when the key is missing', () => {
    const notice = speechFailureNoticeOf({
      failure: ESpeechFailure.NeedsGatewayKey,
      message: 'Add an AI Gateway key to synthesize speech.',
    })
    expect(notice.title).toBe('Read aloud needs a gateway key')
    expect(notice.message).toBe('Add an AI Gateway key to synthesize speech.')
    expect(notice.actions.some((action) => action.opensGatewayKey)).toBe(true)
    expect(notice.actions.map((action) => action.text)).toContain('Add Key')
  })

  it('does not offer the gateway key screen for an ordinary failure', () => {
    const notice = speechFailureNoticeOf({
      failure: ESpeechFailure.Unavailable,
      message: 'The audio could not be played.',
    })
    expect(notice.title).toBe('Read aloud stopped')
    expect(notice.message).toBe('The audio could not be played.')
    expect(notice.actions.every((action) => !action.opensGatewayKey)).toBe(true)
  })

  it('falls back to a plain message when the failure carries none', () => {
    const notice = speechFailureNoticeOf({ failure: ESpeechFailure.Unavailable, message: '   ' })
    expect(notice.message.length).toBeGreaterThan(0)
  })
})
