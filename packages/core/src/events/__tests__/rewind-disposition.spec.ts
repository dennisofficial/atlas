import { describe, expect, it } from 'bun:test'

import { ERewindDisposition, REWIND_DISPOSITION, rewindDisposition } from '../rewind-disposition'

const typesWith = (disposition: ERewindDisposition): string[] =>
  Object.entries(REWIND_DISPOSITION)
    .filter(([, value]) => value === disposition)
    .map(([type]) => type)
    .sort()

describe('rewindDisposition', () => {
  it('keeps what happened outside the conversation, and the model picked for a sub-agent', () => {
    expect(typesWith(ERewindDisposition.Keep)).toEqual([
      'agent-model-set',
      'checkout-observed',
      'location-changed',
      'mcp-sign-in-granted',
      'mcp-task-ended',
      'model-wait-cleared',
      'model-waiting',
      'pod-ran-out-of-memory',
      'pod-resize-started',
      'pod-resized',
      'pr-event',
      'run-event',
      'session-archived',
    ])
  })

  it('ties process endings to whether their creator was cut', () => {
    expect(typesWith(ERewindDisposition.KeepUnlessCreatorCut)).toEqual([
      'agent-ended',
      'background-shell-awaiting-input',
      'background-shell-ended',
      'background-shell-matched',
      'background-shell-still-running',
      'service-ended',
    ])
  })

  it('discards conversation turns and the creations a cut destroys', () => {
    expect(rewindDisposition('user-said')).toBe(ERewindDisposition.Discard)
    expect(rewindDisposition('agent-spawned')).toBe(ERewindDisposition.Discard)
    expect(rewindDisposition('background-shell-started')).toBe(ERewindDisposition.Discard)
  })
})
