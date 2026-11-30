import { describe, expect, it } from 'bun:test'

import { CredentialsUnavailableError } from '../config/agent-host-credential-port'
import { SessionNotFoundError } from '../config/config-reader'
import { BYOK_RETIRED_GAP } from '@dltech/atlas-pods/runtime/sandbox-not-configured-error'
import { SandboxNotConfiguredError } from '../runtime/session-runtime-factory'
import { startFailureReason } from '../start-failure-reason'

describe('startFailureReason', () => {
  it('tells the user to retry when the platform has no sandbox credential', () => {
    expect(startFailureReason(new SandboxNotConfiguredError('platform-credential'))).toBe(
      'Atlas has no sandbox available for this session right now. Retry in a moment.',
    )
  })

  it('tells the user a session on a retired own sandbox key needs a new session', () => {
    expect(startFailureReason(new SandboxNotConfiguredError(BYOK_RETIRED_GAP))).toBe(
      "This session ran on your own sandbox key, which Atlas no longer supports. Start a new session to continue on Atlas's sandboxes.",
    )
  })

  it('tells the user what to do about missing model accounts', () => {
    expect(startFailureReason(new CredentialsUnavailableError('no model account'))).toBe(
      'No model account is available. Check your model accounts in Settings, then retry.',
    )
  })

  it('names the model and the missing provider, then says how to connect it', () => {
    expect(
      startFailureReason(
        new CredentialsUnavailableError('no openai account', {
          providerId: 'openai',
          modelId: 'gpt-5.6',
        }),
      ),
    ).toBe(
      "Your main agent is set to GPT-5.6, but OpenAI isn't connected. Connect OpenAI in Settings → Providers, or pick another model in Settings → Models & Effort, then retry.",
    )
  })

  it('says a deleted session is gone', () => {
    expect(startFailureReason(new SessionNotFoundError('s-1'))).toBe(
      'This session no longer exists.',
    )
  })

  it('keeps the message of anything else', () => {
    expect(startFailureReason(new Error('connection reset'))).toBe('connection reset')
    expect(startFailureReason('boom')).toBe('boom')
  })
})
