import { describe, expect, it } from 'bun:test'

import { denialClassOf } from './denial-class'

const PR_WATCH =
  "Atlas is delivering this pull request's events to you through a subscription. It will wake you when CI reaches a verdict, a comment arrives, or the pull request merges. Do not poll or watch."

const PR_SUBSCRIBE =
  'Atlas delivers pull request events through a subscription. Call `subscribe` with provider `github.pull-request`, then end your turn.'

const RUN_WAKE =
  'Atlas is already delivering this workflow run to you and will wake you when it finishes. End your turn.'

const RUN_SUBSCRIBE =
  'Do not watch runs from bash. Call `subscribe` with provider `github.workflow-run`, then end your turn.'

const CLASSIFIER =
  'Atlas stopped this call before it ran: the command reads a credential file. Ask the operator before retrying.'

const HOOK_FAILED = 'the plan hook failed: the budget ran out'

describe('denialClassOf', () => {
  it('classes an interrupted denial before it reads the reason', () => {
    expect(denialClassOf({ reason: PR_WATCH, interrupted: true })).toBe('interrupted')
    expect(denialClassOf({ reason: 'something else', interrupted: true })).toBe('interrupted')
  })

  it('classes both pull-request watch denials', () => {
    expect(denialClassOf({ reason: PR_WATCH })).toBe('github-pr-watch')
    expect(denialClassOf({ reason: PR_SUBSCRIBE })).toBe('github-pr-watch')
  })

  it('classes both workflow-run watch denials', () => {
    expect(denialClassOf({ reason: RUN_WAKE })).toBe('github-run-watch')
    expect(denialClassOf({ reason: RUN_SUBSCRIBE })).toBe('github-run-watch')
  })

  it('classes a classifier refusal', () => {
    expect(denialClassOf({ reason: CLASSIFIER })).toBe('classifier')
  })

  it('classes a hook failure anchored at the start of the reason', () => {
    expect(denialClassOf({ reason: HOOK_FAILED })).toBe('hook-failed')
    expect(denialClassOf({ reason: 'a request mentioned the plan hook later' })).not.toBe(
      'hook-failed',
    )
  })

  it('falls back to the coarse reason class for anything else', () => {
    expect(denialClassOf({ reason: 'Refusing to write to /repo/src/file.ts' })).toBe(
      'write-refusal',
    )
    expect(denialClassOf({ reason: 'something entirely different happened' })).toBe('other')
  })

  it('never carries the reason text into the class', () => {
    const classified = denialClassOf({ reason: PR_WATCH })
    expect(classified).not.toContain(' ')
    expect(classified).not.toContain('Atlas')
  })
})
