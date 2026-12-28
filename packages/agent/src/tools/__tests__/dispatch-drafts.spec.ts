import { describe, expect, it } from 'bun:test'

import { SandboxUnavailableError, toCallId, toRunId, toThreadId } from '@dltech/atlas-core'

import { invalidInputDraft, markDispatchStarted } from '../dispatch-drafts'

const call = {
  callId: toCallId('call-1'),
  name: 'bash',
  input: { description: 'Check current CI state for the PR' },
  runId: toRunId('run-1'),
  threadId: toThreadId('thread-1'),
}

const missingCommand = [
  { path: ['command'], message: 'Invalid input: expected string, received undefined' },
]

describe('invalidInputDraft', () => {
  it('names the rejected field, what the tool takes, and that the call has to be made again', () => {
    const draft = invalidInputDraft({
      call,
      toolName: 'bash',
      issues: missingCommand,
      parameters: { required: ['command'], optional: ['description', 'workdir'] },
    })

    expect(draft).toMatchObject({
      type: 'tool-result',
      error: {
        message:
          'the bash tool rejected this input: command: Invalid input: expected string, received undefined. Nothing ran. bash takes command as required, and also accepts description, workdir. Call bash again with the required fields set.',
      },
    })
  })

  it('still asks for another call when the schema names no parameters', () => {
    const draft = invalidInputDraft({
      call: { ...call, name: 'read' },
      toolName: 'read',
      issues: missingCommand,
      parameters: { required: [], optional: [] },
    })

    expect(draft).toMatchObject({
      type: 'tool-result',
      error: {
        message:
          'the read tool rejected this input: command: Invalid input: expected string, received undefined. Nothing ran. Call read again with the required fields set.',
      },
    })
  })

  it('says the input does not match when the schema reports no field at all', () => {
    const draft = invalidInputDraft({
      call,
      toolName: 'bash',
      issues: [],
      parameters: { required: ['command'], optional: [] },
    })

    expect(draft).toMatchObject({
      type: 'tool-result',
      error: {
        message:
          'the bash tool rejected this input: it does not match the schema. Nothing ran. bash takes command as required and nothing else. Call bash again with the required fields set.',
      },
    })
  })
})

class FailedWake extends SandboxUnavailableError {}

describe('the dispatch marker when the append fails', () => {
  const reason =
    'sandbox for s-1 is unavailable: wake failed: its daemon did not answer on port 3000 within 30s'
  const sandboxDown = `${reason}. Nothing ran. The sandbox did not answer, so more tool calls this turn will not help. Stop making sandbox tool calls, tell the operator what failed, and end your turn. The operator's next message wakes the sandbox again.`

  const failingAppend = (error: Error) => async (): Promise<void> => {
    throw error
  }

  it.each([
    ['an unavailable sandbox', new SandboxUnavailableError(reason)],
    ['a failed wake', new FailedWake(reason)],
  ])('hands %s to the model as it stands, without blaming the marker', async (_, unavailable) => {
    const failure = await markDispatchStarted({
      onDispatchStarted: failingAppend(unavailable),
      call,
      logPort: undefined,
    })

    expect(failure).toBe(sandboxDown)
    expect(failure).not.toContain('did not persist')
  })

  it('still names the marker when the append fails for any other reason', async () => {
    const failure = await markDispatchStarted({
      onDispatchStarted: failingAppend(new Error('disk full')),
      call,
      logPort: undefined,
    })

    expect(failure).toBe(
      'the dispatch marker for bash did not persist, so the call was not run: disk full',
    )
  })

  it('stringifies a failure that is not an error, even with a message field', async () => {
    const failure = await markDispatchStarted({
      onDispatchStarted: async () => {
        throw { message: 'shaped like an error' }
      },
      call,
      logPort: undefined,
    })

    expect(failure).toBe(
      'the dispatch marker for bash did not persist, so the call was not run: [object Object]',
    )
  })
})
