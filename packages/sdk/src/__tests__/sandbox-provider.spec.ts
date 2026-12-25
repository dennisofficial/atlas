import { describe, expect, test } from 'bun:test'

import * as sandbox from '../sandbox'

describe('the sandbox provider contract', () => {
  test('is the base class of every built-in provider', () => {
    expect(sandbox.local()).toBeInstanceOf(sandbox.SandboxProvider)
    expect(sandbox.unprivileged({ uid: 1000, gid: 1000, isolate: false })).toBeInstanceOf(
      sandbox.SandboxProvider,
    )
  })

  test('names a gone sandbox and gives it a default message', () => {
    const error = new sandbox.SandboxGoneError()

    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('SandboxGoneError')
    expect(error.message).toBe('The sandbox session no longer exists')
    expect(new sandbox.SandboxGoneError('expired').message).toBe('expired')
  })
})
