import { describe, expect, it } from 'bun:test'

import { ESandboxWakeFailure } from '../../record/sandbox-wake'
import { DAEMON_READY_DEADLINE_MS } from '../daemon-ready-deadline'
import {
  SANDBOX_UNREACHABLE_GUIDANCE,
  SandboxUnavailableError,
  sandboxWakeFailureOf,
} from '../sandbox-unavailable'

class FailedWake extends SandboxUnavailableError {}

describe('SandboxUnavailableError', () => {
  it('tells the model why the sandbox is gone, that nothing ran, and to end its turn', () => {
    const error = new SandboxUnavailableError('sandbox for s-1 is unavailable: no answer')

    expect(error.message).toBe(
      "sandbox for s-1 is unavailable: no answer. Nothing ran. The sandbox did not answer, so more tool calls this turn will not help. Stop making sandbox tool calls, tell the operator what failed, and end your turn. The operator's next message wakes the sandbox again.",
    )
    expect(error.message).toEndWith(SANDBOX_UNREACHABLE_GUIDANCE)
    expect(error.name).toBe('SandboxUnavailableError')
  })
})

describe('sandboxWakeFailureOf', () => {
  const wakeFailure = { failure: ESandboxWakeFailure.Provider, sandboxReason: 'no capacity' }

  it('reads why the wake failed off the error and off a subclass of it', () => {
    const plain = new SandboxUnavailableError('no answer')
    plain.wakeFailure = wakeFailure
    const failedWake = new FailedWake('no answer')
    failedWake.wakeFailure = wakeFailure

    expect(sandboxWakeFailureOf(plain)).toEqual(wakeFailure)
    expect(sandboxWakeFailureOf(failedWake)).toEqual(wakeFailure)
  })

  it('answers nothing for a cancelled wake, another error or a lookalike', () => {
    expect(sandboxWakeFailureOf(new SandboxUnavailableError('cancelled'))).toBeUndefined()
    expect(sandboxWakeFailureOf(Object.assign(new Error('other'), { wakeFailure }))).toBeUndefined()
    expect(sandboxWakeFailureOf({ wakeFailure })).toBeUndefined()
  })
})

describe('DAEMON_READY_DEADLINE_MS', () => {
  it('gives the daemon two minutes', () => {
    expect(DAEMON_READY_DEADLINE_MS).toBe(120_000)
  })
})
